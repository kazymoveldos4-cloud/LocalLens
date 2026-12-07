-- Manual owner application AFTER 202612050001_stage6_events.sql. No user write grants.
begin;
alter table public.events drop constraint events_source_check;
alter table public.events add constraint events_source_check
 check (source is null or source in ('ticketmaster','seatgeek'));
alter table public.events drop constraint events_provider_bounds;
alter table public.events add constraint events_provider_bounds
 check (source is null or (
  external_id is not null and expires_at is not null and expires_at>updated_at
  and expires_at<=updated_at+interval '24 hours'
  and (not is_published or (name is not null and event_payload is not null
       and jsonb_typeof(event_payload)='object' and octet_length(event_payload::text)<=65536))));
drop policy events_fresh_read on public.events;
create policy events_fresh_read on public.events as restrictive for select to anon,authenticated
 using (source is null or expires_at>now());
-- RPC event checks already select under caller RLS, including the stronger freshness policy.
-- Keep the old helper name for existing retention jobs; it now prunes both providers.
create or replace function public.prune_ticketmaster_events() returns bigint
language plpgsql security invoker set search_path='' as $$
declare affected bigint;
begin
 update public.events set is_published=false,name=null,country=null,city=null,description='',
 starts_at=null,ends_at=null,source_url=null,country_code=null,event_category=null,event_payload=null,event_status='expired'
 where source in ('ticketmaster','seatgeek') and expires_at<=now() and event_payload is not null;
 get diagnostics affected=row_count;
 return affected;
end;
$$;
revoke all on function public.prune_ticketmaster_events() from public,anon,authenticated;
commit;
