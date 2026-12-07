-- Stage 3 additive migration. Review and apply manually; no data/identity seed.
-- Requires Stage 1. Existing public RPC signatures remain compatible.
begin;
alter table public.trips
 add column destination_country text check (char_length(btrim(destination_country)) between 1 and 100),
 add column destination_city text check (char_length(btrim(destination_city)) between 1 and 200),
 add column start_date date check (start_date between date '2000-01-01' and date '2100-12-31'),
 add column end_date date check (end_date between date '2000-01-01' and date '2100-12-31'),
 add column version integer not null default 1 check (version>=1),
 add constraint trips_date_pair check ((start_date is null and end_date is null)
 or (start_date is not null and end_date is not null and end_date>=start_date));
create or replace function public.trip_document(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
 select jsonb_build_object('id', t.id, 'user_id', t.user_id, 'title', t.title,
  'created_at', t.created_at,'destination_country',t.destination_country,
  'destination_city',t.destination_city,'start_date',t.start_date,'end_date',t.end_date,
  'version',t.version, 'days', coalesce((
   select jsonb_agg(jsonb_build_object('id', d.id, 'user_id', d.user_id,
    'day_number', d.day_number, 'stops', coalesce((
     select jsonb_agg(jsonb_build_object('id', s.id, 'user_id', s.user_id,
      'position', s.position, 'place_id', s.place_id) order by s.position)
     from public.trip_stops s where s.trip_day_id = d.id and s.user_id = auth.uid()
    ), '[]'::jsonb)) order by d.day_number)
   from public.trip_days d where d.trip_id = t.id and d.user_id = auth.uid()
  ), '[]'::jsonb))
 from public.trips t where t.id = p_id and t.user_id = auth.uid();
$$;

create or replace function public.create_trip(p_trip jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
 owner_id uuid := auth.uid(); trip_id uuid; day_id uuid;
 day_item jsonb; stop_item jsonb; day_no integer := 0; stop_no integer;
 title_text text; total_stops integer := 0;
 country_text text; city_text text; starts date; ends date; current_version integer;
begin
 if owner_id is null then
  raise exception 'Authentication required' using errcode = '42501';
 end if;
 if jsonb_typeof(p_trip) is distinct from 'object' then
  raise exception 'Invalid trip' using errcode = '22023';
 end if;
 if p_trip - array['title','days','destination_country','destination_city','start_date','end_date'] <> '{}'::jsonb
  or jsonb_typeof(p_trip->'title') is distinct from 'string'
  or jsonb_typeof(p_trip->'days') is distinct from 'array' then
  raise exception 'Invalid trip fields' using errcode = '22023';
 end if;
 title_text := btrim(p_trip->>'title');
 if char_length(title_text) not between 1 and 80
  or jsonb_array_length(p_trip->'days') not between 1 and 14 then
  raise exception 'Invalid trip bounds' using errcode = '22023';
 end if;

 if (p_trip ? 'destination_country' and p_trip->'destination_country' <> 'null'::jsonb
     and jsonb_typeof(p_trip->'destination_country') <> 'string')
 or (p_trip ? 'destination_city' and p_trip->'destination_city' <> 'null'::jsonb
     and jsonb_typeof(p_trip->'destination_city') <> 'string') then
  raise exception 'Invalid destination fields' using errcode='22023';
 end if;
 country_text:=btrim(p_trip->>'destination_country'); city_text:=btrim(p_trip->>'destination_city');
 if char_length(country_text) not between 1 and 100 or char_length(city_text) not between 1 and 200 then
  raise exception 'Invalid destination bounds' using errcode='22023';
 end if;
 if (p_trip->>'start_date' is not null and (jsonb_typeof(p_trip->'start_date') <> 'string'
     or p_trip->>'start_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
 or (p_trip->>'end_date' is not null and (jsonb_typeof(p_trip->'end_date') <> 'string'
     or p_trip->>'end_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) then
  raise exception 'Invalid date format' using errcode='22023';
 end if;
 starts:=(p_trip->>'start_date')::date; ends:=(p_trip->>'end_date')::date;
 if (starts is null) <> (ends is null)
 or starts < date '2000-01-01' or ends > date '2100-12-31'
 or ends-starts+1 < jsonb_array_length(p_trip->'days') then
  raise exception 'Invalid trip dates' using errcode='22023';
 end if;
 insert into public.trips(user_id,title,destination_country,destination_city,start_date,end_date)
 values(owner_id,title_text,country_text,city_text,starts,ends) returning id into trip_id;
 for day_item in select value from jsonb_array_elements(p_trip->'days') loop
  if jsonb_typeof(day_item) is distinct from 'object' then
   raise exception 'Invalid day' using errcode = '22023';
  end if;
  if day_item - 'stops' <> '{}'::jsonb
   or jsonb_typeof(day_item->'stops') is distinct from 'array' then
   raise exception 'Invalid day fields' using errcode = '22023';
  end if;
  if jsonb_array_length(day_item->'stops') > 50 then
   raise exception 'Too many stops' using errcode = '22023';
  end if;
  day_no := day_no + 1;
  insert into public.trip_days(trip_id,user_id,day_number) values(trip_id,owner_id,day_no)
   returning id into day_id;
  stop_no := 0;
  for stop_item in select value from jsonb_array_elements(day_item->'stops') loop
   if jsonb_typeof(stop_item) is distinct from 'object' then
    raise exception 'Invalid stop' using errcode = '22023';
   end if;
   if stop_item - 'place_id' <> '{}'::jsonb
    or jsonb_typeof(stop_item->'place_id') is distinct from 'string' then
    raise exception 'Invalid stop fields' using errcode = '22023';
   end if;
   if not exists(select 1 from public.places where id = (stop_item->>'place_id')::uuid
     and is_published and is_public_landmark) then
    raise exception 'Published place not found' using errcode = '23503';
   end if;
   stop_no := stop_no + 1; total_stops := total_stops + 1;
   insert into public.trip_stops(trip_day_id,user_id,place_id,position)
    values(day_id,owner_id,(stop_item->>'place_id')::uuid,stop_no);
  end loop;
 end loop;
 if total_stops = 0 then
  raise exception 'At least one stop is required' using errcode = '22023';
 end if;
 return public.trip_document(trip_id);
end $$;
create function public.update_trip(p_id uuid,p_trip jsonb,p_expected_version integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
 owner_id uuid := auth.uid(); trip_id uuid; day_id uuid;
 day_item jsonb; stop_item jsonb; day_no integer := 0; stop_no integer;
 title_text text; total_stops integer := 0;
 country_text text; city_text text; starts date; ends date; current_version integer;
begin
 if owner_id is null then
  raise exception 'Authentication required' using errcode = '42501';
 end if;
 select t.id,t.version into trip_id,current_version from public.trips t
 where t.id=p_id and t.user_id=owner_id for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 if p_expected_version is null or p_expected_version<>current_version then
  raise exception 'Trip changed; reload before updating' using errcode='40001';
 end if;
 if jsonb_typeof(p_trip) is distinct from 'object' then
  raise exception 'Invalid trip' using errcode = '22023';
 end if;
 if p_trip - array['title','days','destination_country','destination_city','start_date','end_date'] <> '{}'::jsonb
  or jsonb_typeof(p_trip->'title') is distinct from 'string'
  or jsonb_typeof(p_trip->'days') is distinct from 'array' then
  raise exception 'Invalid trip fields' using errcode = '22023';
 end if;
 title_text := btrim(p_trip->>'title');
 if char_length(title_text) not between 1 and 80
  or jsonb_array_length(p_trip->'days') not between 1 and 14 then
  raise exception 'Invalid trip bounds' using errcode = '22023';
 end if;

 if (p_trip ? 'destination_country' and p_trip->'destination_country' <> 'null'::jsonb
     and jsonb_typeof(p_trip->'destination_country') <> 'string')
 or (p_trip ? 'destination_city' and p_trip->'destination_city' <> 'null'::jsonb
     and jsonb_typeof(p_trip->'destination_city') <> 'string') then
  raise exception 'Invalid destination fields' using errcode='22023';
 end if;
 country_text:=btrim(p_trip->>'destination_country'); city_text:=btrim(p_trip->>'destination_city');
 if char_length(country_text) not between 1 and 100 or char_length(city_text) not between 1 and 200 then
  raise exception 'Invalid destination bounds' using errcode='22023';
 end if;
 if (p_trip->>'start_date' is not null and (jsonb_typeof(p_trip->'start_date') <> 'string'
     or p_trip->>'start_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
 or (p_trip->>'end_date' is not null and (jsonb_typeof(p_trip->'end_date') <> 'string'
     or p_trip->>'end_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) then
  raise exception 'Invalid date format' using errcode='22023';
 end if;
 starts:=(p_trip->>'start_date')::date; ends:=(p_trip->>'end_date')::date;
 if (starts is null) <> (ends is null)
 or starts < date '2000-01-01' or ends > date '2100-12-31'
 or ends-starts+1 < jsonb_array_length(p_trip->'days') then
  raise exception 'Invalid trip dates' using errcode='22023';
 end if;
 update public.trips set title=title_text,destination_country=country_text,
 destination_city=city_text,start_date=starts,end_date=ends,version=version+1
 where id=p_id and user_id=owner_id;
 delete from public.trip_days where trip_days.trip_id=p_id and user_id=owner_id;
 for day_item in select value from jsonb_array_elements(p_trip->'days') loop
  if jsonb_typeof(day_item) is distinct from 'object' then
   raise exception 'Invalid day' using errcode = '22023';
  end if;
  if day_item - 'stops' <> '{}'::jsonb
   or jsonb_typeof(day_item->'stops') is distinct from 'array' then
   raise exception 'Invalid day fields' using errcode = '22023';
  end if;
  if jsonb_array_length(day_item->'stops') > 50 then
   raise exception 'Too many stops' using errcode = '22023';
  end if;
  day_no := day_no + 1;
  insert into public.trip_days(trip_id,user_id,day_number) values(trip_id,owner_id,day_no)
   returning id into day_id;
  stop_no := 0;
  for stop_item in select value from jsonb_array_elements(day_item->'stops') loop
   if jsonb_typeof(stop_item) is distinct from 'object' then
    raise exception 'Invalid stop' using errcode = '22023';
   end if;
   if stop_item - 'place_id' <> '{}'::jsonb
    or jsonb_typeof(stop_item->'place_id') is distinct from 'string' then
    raise exception 'Invalid stop fields' using errcode = '22023';
   end if;
   if not exists(select 1 from public.places where id = (stop_item->>'place_id')::uuid
     and is_published and is_public_landmark) then
    raise exception 'Published place not found' using errcode = '23503';
   end if;
   stop_no := stop_no + 1; total_stops := total_stops + 1;
   insert into public.trip_stops(trip_day_id,user_id,place_id,position)
    values(day_id,owner_id,(stop_item->>'place_id')::uuid,stop_no);
  end loop;
 end loop;
 if total_stops = 0 then
  raise exception 'At least one stop is required' using errcode = '22023';
 end if;
 return public.trip_document(trip_id);
end $$;

revoke all on function public.create_trip(jsonb),public.trip_document(uuid),
 public.update_trip(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.create_trip(jsonb),public.trip_document(uuid),
 public.update_trip(uuid,jsonb,integer) to authenticated;
commit;
