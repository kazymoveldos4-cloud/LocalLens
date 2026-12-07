-- LocalLens Stage 4: persistent private AI history. Apply manually, after Stage 1.
-- No service_role, SECURITY DEFINER, publication changes or automatic execution.
begin;

create table public.ai_conversations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    title text not null check (length(btrim(title)) between 1 and 100),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    version integer not null default 0 check (version >= 0),
    generation_id uuid,
    lease_until timestamptz,
    unique(id, user_id),
    check ((generation_id is null) = (lease_until is null))
);
create index ai_conversations_owner_updated on public.ai_conversations(user_id, updated_at desc, id);

create table public.ai_messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null,
    user_id uuid not null,
    role text not null check (role in ('user', 'assistant')),
    text text not null,
    result jsonb,
    message_order integer not null check (message_order between 1 and 1000),
    created_at timestamptz not null default now(),
    foreign key(conversation_id, user_id)
        references public.ai_conversations(id, user_id) on delete cascade,
    unique(conversation_id, message_order),
    check (length(btrim(text)) between 1 and
           case when role = 'user' then 2000 else 12000 end),
    check (
        (role = 'user' and result is null) or
        (role = 'assistant' and result is not null and coalesce(
            jsonb_typeof(result) = 'object' and octet_length(result::text) <= 131072 and
            result ?& array['answer','place_ids','general_advice','clarification','plan',
                            'conversation_id','places','general_advice_verified'] and
            result->>'answer' = text and result->>'conversation_id' = conversation_id::text and
            jsonb_typeof(result->'places') = 'array' and
            jsonb_array_length(result->'places') <= 8 and
            jsonb_typeof(result->'place_ids') = 'array' and
            jsonb_array_length(result->'place_ids') <= 8 and
            jsonb_typeof(result->'general_advice') = 'array' and
            jsonb_array_length(result->'general_advice') <= 8 and
            result->'general_advice_verified' = 'false'::jsonb, false))
    )
);
create index ai_messages_owner_conversation on public.ai_messages(user_id, conversation_id, message_order);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
revoke all on public.ai_conversations, public.ai_messages from public, anon, authenticated;
grant select, insert, update, delete on public.ai_conversations, public.ai_messages to authenticated;

create policy ai_conversations_owner on public.ai_conversations to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_messages_owner on public.ai_messages to authenticated
    using (user_id = (select auth.uid()) and exists (
        select 1 from public.ai_conversations c
        where c.id = conversation_id and c.user_id = (select auth.uid())))
    with check (user_id = (select auth.uid()) and exists (
        select 1 from public.ai_conversations c
        where c.id = conversation_id and c.user_id = (select auth.uid())));

create function public.ai_claim_generation(
    p_id uuid, p_generation uuid, p_version integer, p_message text, p_regenerate boolean
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    c public.ai_conversations;
    last_pos integer;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    select * into c from public.ai_conversations where id = p_id and user_id = auth.uid() for update;
    if not found then raise exception 'Conversation unavailable' using errcode = '42501'; end if;
    if p_generation is null or p_version is null or p_regenerate is null or
       p_message is null or length(btrim(p_message)) not between 3 and 2000 then
        raise exception 'Invalid generation request' using errcode = '22023';
    end if;
    if c.version <> p_version or (c.lease_until is not null and c.lease_until > now()) then
        raise exception 'Conversation changed or busy' using errcode = '40001';
    end if;
    if p_regenerate then
        select max(message_order) into last_pos from public.ai_messages where conversation_id = p_id;
        if not exists (select 1 from public.ai_messages where conversation_id = p_id
                and message_order = last_pos and role = 'assistant') or
           not exists (select 1 from public.ai_messages where conversation_id = p_id
                and message_order = last_pos - 1 and role = 'user' and text = p_message) then
            raise exception 'No matching completed turn' using errcode = '40001';
        end if;
    end if;
    update public.ai_conversations set generation_id = p_generation,
        lease_until = now() + interval '120 seconds'
        where id = p_id and user_id = auth.uid();
    return jsonb_build_object('id', p_id, 'version', c.version, 'generation_id', p_generation);
end;
$$;

create function public.ai_complete_generation(
    p_id uuid, p_generation uuid, p_version integer, p_message text,
    p_result jsonb, p_regenerate boolean
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    c public.ai_conversations;
    last_pos integer;
begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    select * into c from public.ai_conversations where id = p_id and user_id = auth.uid() for update;
    if not found then raise exception 'Conversation unavailable' using errcode = '42501'; end if;
    if c.generation_id is distinct from p_generation or p_generation is null or
       p_version is null or c.version <> p_version or c.lease_until <= now() then
        raise exception 'Stale generation' using errcode = '40001';
    end if;
    if p_regenerate is null or p_message is null or length(btrim(p_message)) not between 3 and 2000 then
        raise exception 'Invalid message' using errcode = '22023';
    end if;
    select coalesce(max(message_order), 0) into last_pos from public.ai_messages where conversation_id = p_id;
    if p_regenerate then
        if not exists (select 1 from public.ai_messages where conversation_id = p_id
                and message_order = last_pos and role = 'assistant') or
           not exists (select 1 from public.ai_messages where conversation_id = p_id
                and message_order = last_pos - 1 and role = 'user' and text = p_message) then
            raise exception 'Conversation changed' using errcode = '40001';
        end if;
        delete from public.ai_messages where conversation_id = p_id and user_id = auth.uid()
            and message_order >= last_pos - 1;
        last_pos := last_pos - 2;
    end if;
    if last_pos >= 1000 then raise exception 'Start a new conversation' using errcode = '22023'; end if;
    -- Both rows commit together; failed validation leaves the previous history unchanged.
    insert into public.ai_messages(conversation_id,user_id,role,text,result,message_order)
        values (p_id,auth.uid(),'user',p_message,null,last_pos+1),
               (p_id,auth.uid(),'assistant',p_result->>'answer',p_result,last_pos+2);
    update public.ai_conversations set version = version + 1, updated_at = now(),
        generation_id = null, lease_until = null where id = p_id and user_id = auth.uid();
    return jsonb_build_object('id', p_id, 'version', c.version + 1);
end;
$$;

create function public.ai_release_generation(p_id uuid, p_generation uuid)
returns void language sql security invoker set search_path = '' as $$
    update public.ai_conversations set generation_id = null, lease_until = null
        where id = p_id and user_id = auth.uid() and generation_id = p_generation;
$$;

revoke all on function public.ai_claim_generation(uuid,uuid,integer,text,boolean)
    from public, anon, authenticated;
revoke all on function public.ai_complete_generation(uuid,uuid,integer,text,jsonb,boolean)
    from public, anon, authenticated;
revoke all on function public.ai_release_generation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.ai_claim_generation(uuid,uuid,integer,text,boolean) to authenticated;
grant execute on function public.ai_complete_generation(uuid,uuid,integer,text,jsonb,boolean) to authenticated;
grant execute on function public.ai_release_generation(uuid,uuid) to authenticated;
commit;
