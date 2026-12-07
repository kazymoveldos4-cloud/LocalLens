-- Synthetic test fixtures. Executed only in a disposable in-memory PostgreSQL.
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002');
insert into public.profiles(id,display_name) select id,'Private name' from auth.users;
insert into public.places(id,name,country,latitude,longitude,source_url,coordinate_source_url,
 verified_at,is_public_landmark,is_published) values
 ('10000000-0000-4000-8000-000000000001','Synthetic public landmark','Test',0,0,
 'https://example.test/source','https://example.test/coords',now(),true,true),
 ('10000000-0000-4000-8000-000000000002','Synthetic unpublished landmark','Test',0,0,
 'https://example.test/source','https://example.test/coords',now(),true,false);
insert into public.places(id,name,country,latitude,longitude,source_url,coordinate_source_url,
 verified_at,is_public_landmark,is_published) values
 ('10000000-0000-4000-8000-000000000003','Another synthetic public landmark','Test',1,1,
 'https://example.test/source','https://example.test/coords',now(),true,true);
insert into public.events(id,name,country,source_url,verified_at,is_published) values
 ('20000000-0000-4000-8000-000000000001','Synthetic public event','Test',
 'https://example.test/event',now(),true),
 ('20000000-0000-4000-8000-000000000002','Synthetic unpublished event','Test',
 'https://example.test/event',now(),false);
insert into public.trips(id,user_id,title) values
 ('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Bob private trip');
insert into public.trip_days(id,user_id,trip_id,day_number) values
 ('40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',
  '30000000-0000-4000-8000-000000000001',1);
insert into public.trip_stops(user_id,trip_day_id,place_id,position) values
 ('00000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000001',1);
insert into public.saved_places(user_id,place_id) values
 ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001');
insert into public.saved_events(user_id,event_id) values
 ('00000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001');
insert into public.wildlens_searches(user_id,external_processing_consent) values
 ('00000000-0000-4000-8000-000000000002',true);

create function public.test_assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'TEST FAILED: %',label; end if; end $$;

select public.test_assert((select count(*)=10 from pg_class where relnamespace='public'::regnamespace
 and relkind='r' and relrowsecurity and relforcerowsecurity),'RLS and FORCE on all ten tables');
select public.test_assert((select count(*)=0 from pg_proc where pronamespace='public'::regnamespace
 and proname in ('create_trip','trip_document') and prosecdef),'RPC invoker security');

set role anon;
select public.test_assert((select count(*)=2 from public.places),'anon published places only');
select public.test_assert((select count(*)=1 from public.events),'anon published events only');
do $$ begin
 begin perform * from public.trips; raise exception 'TEST FAILED anon trips';
 exception when insufficient_privilege then null; end;
 begin perform public.create_trip('{}'); raise exception 'TEST FAILED anon RPC';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$
declare t text; n integer;
begin
 foreach t in array array['saved_places','saved_events','trips','trip_days','trip_stops',
 'wildlens_searches'] loop
  execute format('select count(*) from public.%I',t) into n;
  perform public.test_assert(n=0,'Alice cannot read Bob '||t);
 end loop;
end $$;
select public.test_assert((select count(*)=1 from public.profiles),'profiles private');
select public.test_assert(public.trip_document('30000000-0000-4000-8000-000000000001') is null,
 'foreign trip RPC invisible');

-- All these attempts must fail even if the client calls PostgREST directly.
do $$ begin
 begin insert into public.saved_places(user_id,place_id) values
 ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001');
 raise exception 'TEST FAILED owner spoof'; exception when insufficient_privilege then null; end;
 begin insert into public.saved_places(place_id) values
 ('10000000-0000-4000-8000-000000000002');
 raise exception 'TEST FAILED unpublished save'; exception when insufficient_privilege then null; end;
 begin insert into public.trip_days(trip_id,day_number) values
 ('30000000-0000-4000-8000-000000000001',2);
 raise exception 'TEST FAILED foreign parent'; exception when foreign_key_violation then null; end;
 begin insert into public.trip_stops(trip_day_id,place_id,position) values
 ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003',2);
 raise exception 'TEST FAILED foreign day'; exception when foreign_key_violation then null; end;
 begin insert into public.events(name,country,source_url,verified_at) values
 ('Injected','Test','https://example.test',now());
 raise exception 'TEST FAILED catalog write'; exception when insufficient_privilege then null; end;
 begin insert into public.wildlens_searches(external_processing_consent) values(true);
 raise exception 'TEST FAILED reserved history write';
 exception when insufficient_privilege then null; end;
end $$;

insert into public.saved_places(place_id) values ('10000000-0000-4000-8000-000000000001');
insert into public.saved_events(event_id) values ('20000000-0000-4000-8000-000000000001');
select public.test_assert((select count(*)=1 from public.saved_places),'own saved place');
do $$ begin
 begin update public.saved_places set user_id='00000000-0000-4000-8000-000000000002';
 raise exception 'TEST FAILED owner transfer'; exception when insufficient_privilege then null; end;
 begin update public.saved_events set event_id='20000000-0000-4000-8000-000000000002';
 raise exception 'TEST FAILED unpublished event update';
 exception when insufficient_privilege then null; end;
end $$;

select public.create_trip('{"title":"Synthetic trip","days":[{"stops":[{"place_id":"10000000-0000-4000-8000-000000000001"}]},{"stops":[]}]}');
select public.test_assert((select count(*)=1 from public.trips),'own RPC trip created');
select public.test_assert((select count(*)=2 from public.trip_days),'RPC days atomic');
select public.test_assert((select count(*)=1 from public.trip_stops),'RPC stop created');

do $$
declare before_count integer; bad jsonb;
begin
 select count(*) into before_count from public.trips;
 foreach bad in array array[
  '{"title":"Partial must rollback","days":[{"stops":[{"place_id":"10000000-0000-4000-8000-000000000001"},{"place_id":"99999999-0000-4000-8000-000000000001"}]}]}'::jsonb,
  '{"title":"Empty","days":[{"stops":[]}]}'::jsonb,
  '{"title":"Bad","days":"not-array"}'::jsonb,
  '{"title":"Bad","days":[{"stops":[]}],"user_id":"00000000-0000-4000-8000-000000000002"}'::jsonb
 ] loop
  begin perform public.create_trip(bad); raise exception 'TEST FAILED invalid RPC accepted';
  exception when foreign_key_violation or invalid_parameter_value then null; end;
 end loop;
 perform public.test_assert((select count(*)=before_count from public.trips),'no partial trips');
 perform public.test_assert((select count(*)=2 from public.trip_days),'no partial days');
 perform public.test_assert((select count(*)=1 from public.trip_stops),'no partial stops');
end $$;

-- Invisible foreign modifications affect zero rows; Bob's records remain intact.
update public.trips set title='stolen' where user_id='00000000-0000-4000-8000-000000000002';
delete from public.saved_places where user_id='00000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
select public.test_assert((select title='Bob private trip' from public.trips),'Bob trip unchanged');
select public.test_assert((select count(*)=1 from public.saved_places),'Bob save unchanged');
select public.test_assert((select count(*)=1 from public.wildlens_searches),'Bob own history visible');
reset role;
select 'PASS: migration, privileges, RLS, owner isolation, publication, atomic RPC rollback' as result;
