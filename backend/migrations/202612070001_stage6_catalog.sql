-- NEW manual migration AFTER the already-applied Stage 6 migrations. Do not repeat 001/002.
begin;
-- Curated catalog rows use SQL source=NULL; event_payload.source identifies them.
-- Existing non-catalog NULL-source legacy records keep their previous visibility.
create policy events_catalog_fresh_read on public.events as restrictive for select to anon,authenticated
 using ((event_payload->>'source') is distinct from 'catalog' or
        (expires_at>now() and event_status is distinct from 'cancelled'));
create index events_curated_dates on public.events(starts_at,id)
 where source is null and event_payload->>'source'='catalog' and is_published;
-- No catalog write grants or SECURITY DEFINER functions are introduced.
create function public.hide_ended_catalog_events() returns bigint
language plpgsql security invoker set search_path='' as $$
declare affected bigint;
begin
 update public.events set is_published=false
 where source is null and event_payload->>'source'='catalog'
 and is_published and (expires_at<=now() or event_status='cancelled');
 get diagnostics affected=row_count;
 return affected;
end $$;
revoke all on function public.hide_ended_catalog_events() from public,anon,authenticated;
commit;
