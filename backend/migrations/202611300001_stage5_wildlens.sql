-- Stage 5: extend the reserved private table; run manually after local review.
-- Existing consent-only records are retained as legacy, never fabricated as AI results.
begin;
alter table public.wildlens_searches
 add column status text not null default 'legacy',
 add column result jsonb,
 add column place_ids uuid[] not null default '{}';
alter table public.wildlens_searches add constraint wildlens_stage5_result check (
 (status = 'legacy' and result is null and cardinality(place_ids) = 0)
 or (status in ('completed', 'unknown') and result is not null and coalesce(
   jsonb_typeof(result) = 'object'
   and octet_length(result::text) <= 32768
   and result ?& array['confidence','needs_more_info','privacy_sensitive',
                      'observations','hypotheses','clarification']
   and (result - array['confidence','needs_more_info','privacy_sensitive',
                      'observations','hypotheses','clarification']) = '{}'::jsonb
   and result->>'confidence' in ('high','medium','low','unknown')
   and jsonb_typeof(result->'needs_more_info') = 'boolean'
   and jsonb_typeof(result->'privacy_sensitive') = 'boolean'
   and jsonb_typeof(result->'clarification') = 'string'
   and length(result->>'clarification') <= 600
   and jsonb_typeof(result->'observations') = 'array'
   and jsonb_array_length(result->'observations') <= 8
   and jsonb_typeof(result->'hypotheses') = 'array'
   and jsonb_array_length(result->'hypotheses') <= 5
   and ((status = 'unknown') = (result->>'confidence' = 'unknown'))
   and (status <> 'unknown' or
        (result->>'needs_more_info' = 'true' and cardinality(place_ids) = 0))
   and (status <> 'completed' or jsonb_array_length(result->'hypotheses') >= 1)
   and (result->>'privacy_sensitive' <> 'true' or
        (result->>'confidence' = 'unknown' and result->'hypotheses' = '[]'::jsonb
         and result->'observations' = '[]'::jsonb and cardinality(place_ids) = 0)), false)
   and cardinality(place_ids) <= 8 and array_position(place_ids, null) is null)
);
-- Existing owner policy and RLS stay in force. No UPDATE permission is granted.
grant insert, delete on public.wildlens_searches to authenticated;
create policy wildlens_new_results on public.wildlens_searches
 as restrictive for insert to authenticated with check (status <> 'legacy');

-- UUID array references are validated on insert under the caller's RLS-visible catalog.
create function public.wildlens_validate_places() returns trigger
 language plpgsql security invoker set search_path = '' as $$
begin
 if cardinality(new.place_ids) <> (select count(distinct x) from unnest(new.place_ids) x)
 or exists (select 1 from unnest(new.place_ids) x where not exists (
   select 1 from public.places p where p.id = x and p.is_published and p.is_public_landmark))
 then raise exception 'Invalid public catalog reference' using errcode = '23514'; end if;
 return new;
end;
$$;
revoke all on function public.wildlens_validate_places() from public, anon;
create trigger wildlens_public_places before insert on public.wildlens_searches
 for each row execute function public.wildlens_validate_places();
commit;
