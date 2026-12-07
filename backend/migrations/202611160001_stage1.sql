-- LocalLens Stage 1. Review before applying. No seed data, no auth.users trigger.
-- Intended for a fresh Supabase schema. Existing-name conflicts abort, never overwrite.
begin;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text check (char_length(display_name) between 1 and 100),
 locale text not null default 'kk-KZ' check (locale = 'kk-KZ'),
 created_at timestamptz not null default now()
);
create table public.categories (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z][a-z0-9-]{0,63}$'),
 name text not null check (char_length(btrim(name)) between 1 and 100)
);
create table public.places (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 200),
 country text not null check (char_length(btrim(country)) between 1 and 100),
 city text check (char_length(city) <= 200),
 description text not null default '' check (char_length(description) <= 4000),
 latitude double precision not null check (latitude between -90 and 90),
 longitude double precision not null check (longitude between -180 and 180),
 category_id uuid references public.categories(id) on delete set null,
 is_hidden_gem boolean not null default false,
 culture_tags text[] not null default '{}' check (cardinality(culture_tags) <= 20),
 source_url text not null check (source_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$'),
 coordinate_source_url text not null
  check (coordinate_source_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$'),
 verified_at timestamptz not null,
 -- Only reviewed public landmarks; no residential/sensitive/user location publication.
 is_public_landmark boolean not null default false,
 is_published boolean not null default false,
 check (not is_published or is_public_landmark),
 created_at timestamptz not null default now()
);
create table public.events (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 200),
 country text not null check (char_length(btrim(country)) between 1 and 100),
 city text check (char_length(city) <= 200),
 description text not null default '' check (char_length(description) <= 4000),
 category_id uuid references public.categories(id) on delete set null,
 starts_at timestamptz,
 ends_at timestamptz,
 source_url text not null check (source_url ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$'),
 verified_at timestamptz not null,
 is_published boolean not null default false,
 created_at timestamptz not null default now(),
 check (ends_at is null or (starts_at is not null and ends_at >= starts_at))
);
create table public.saved_places (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 place_id uuid not null references public.places(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique (user_id, place_id)
);
create table public.trips (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 80),
 created_at timestamptz not null default now(),
 unique (id, user_id)
);
create table public.trip_days (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 trip_id uuid not null,
 day_number integer not null check (day_number between 1 and 14),
 unique (id, user_id),
 unique (trip_id, day_number),
 foreign key (trip_id, user_id) references public.trips(id, user_id) on delete cascade
);
create table public.trip_stops (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 trip_day_id uuid not null,
 place_id uuid not null references public.places(id) on delete restrict,
 position integer not null check (position between 1 and 50),
 unique (trip_day_id, position),
 unique (trip_day_id, place_id),
 foreign key (trip_day_id, user_id) references public.trip_days(id, user_id) on delete cascade
);
create table public.saved_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 event_id uuid not null references public.events(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique (user_id, event_id)
);
create table public.wildlens_searches (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 external_processing_consent boolean not null check (external_processing_consent),
 created_at timestamptz not null default now()
 -- Reserved only: no images, object paths, coordinates, inferred matches, or prompts.
);

create index places_country_published_idx on public.places(country, id) where is_published;
create index places_category_idx on public.places(category_id);
create index places_gems_idx on public.places(id) where is_published and is_hidden_gem;
create index events_country_dates_idx on public.events(country, starts_at) where is_published;
create index events_dates_idx on public.events(starts_at) where is_published;
create index events_category_idx on public.events(category_id);
create index saved_places_user_created_idx on public.saved_places(user_id, created_at desc, id);
create index saved_places_place_idx on public.saved_places(place_id);
create index trips_user_created_idx on public.trips(user_id, created_at desc, id);
create index trip_days_owner_idx on public.trip_days(user_id);
create index trip_stops_day_owner_idx on public.trip_stops(trip_day_id, user_id);
create index trip_stops_owner_idx on public.trip_stops(user_id);
create index trip_stops_place_idx on public.trip_stops(place_id);
create index saved_events_user_created_idx on public.saved_events(user_id, created_at desc, id);
create index saved_events_event_idx on public.saved_events(event_id);
create index wildlens_searches_owner_idx on public.wildlens_searches(user_id, created_at desc);

-- Supabase defaults can grant broad privileges: revoke explicitly for only our objects.
do $$
declare t text;
begin
 foreach t in array array['profiles','categories','places','events','saved_places',
  'trips','trip_days','trip_stops','saved_events','wildlens_searches'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('alter table public.%I force row level security', t);
  execute format('revoke all on table public.%I from public, anon, authenticated', t);
 end loop;
end $$;
grant select on public.categories, public.places, public.events to anon, authenticated;
create policy categories_read on public.categories for select to anon, authenticated using (true);
create policy places_read on public.places for select to anon, authenticated
 using (is_published and is_public_landmark);
create policy events_read on public.events for select to anon, authenticated using (is_published);

-- No privileged connection: auth.uid() is supplied by Supabase's validated JWT.
do $$
declare t text; owner_column text;
begin
 foreach t in array array['profiles','saved_places','trips','trip_days','trip_stops',
  'saved_events','wildlens_searches'] loop
  owner_column := case when t = 'profiles' then 'id' else 'user_id' end;
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format(
   'create policy own_rows on public.%I for all to authenticated '
   'using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',
   t, owner_column, owner_column);
 end loop;
end $$;
-- Extra restrictive policies apply even to direct PostgREST writes.
create policy saved_public_place on public.saved_places as restrictive for insert to authenticated
 with check (exists (select 1 from public.places p where p.id = place_id and p.is_published));
create policy saved_public_event on public.saved_events as restrictive for insert to authenticated
 with check (exists (select 1 from public.events e where e.id = event_id and e.is_published));
create policy stops_public_place on public.trip_stops as restrictive for insert to authenticated
 with check (exists (select 1 from public.places p where p.id = place_id and p.is_published));
create policy saved_update_public_place on public.saved_places
 as restrictive for update to authenticated
 with check (exists (select 1 from public.places p where p.id = place_id and p.is_published));
create policy saved_update_public_event on public.saved_events
 as restrictive for update to authenticated
 with check (exists (select 1 from public.events e where e.id = event_id and e.is_published));
create policy stops_update_public_place on public.trip_stops as restrictive for update to authenticated
 with check (exists (select 1 from public.places p where p.id = place_id and p.is_published));
-- Reserved feature: no client writes, even with a valid JWT, until its own privacy review.
revoke insert, update, delete on public.wildlens_searches from authenticated;

create function public.trip_document(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
 select jsonb_build_object('id', t.id, 'user_id', t.user_id, 'title', t.title,
  'created_at', t.created_at, 'days', coalesce((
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

create function public.create_trip(p_trip jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
 owner_id uuid := auth.uid(); trip_id uuid; day_id uuid;
 day_item jsonb; stop_item jsonb; day_no integer := 0; stop_no integer;
 title_text text; total_stops integer := 0;
begin
 if owner_id is null then
  raise exception 'Authentication required' using errcode = '42501';
 end if;
 if jsonb_typeof(p_trip) is distinct from 'object' then
  raise exception 'Invalid trip' using errcode = '22023';
 end if;
 if p_trip - array['title','days'] <> '{}'::jsonb
  or jsonb_typeof(p_trip->'title') is distinct from 'string'
  or jsonb_typeof(p_trip->'days') is distinct from 'array' then
  raise exception 'Invalid trip fields' using errcode = '22023';
 end if;
 title_text := btrim(p_trip->>'title');
 if char_length(title_text) not between 1 and 80
  or jsonb_array_length(p_trip->'days') not between 1 and 14 then
  raise exception 'Invalid trip bounds' using errcode = '22023';
 end if;
 insert into public.trips(user_id, title) values(owner_id, title_text) returning id into trip_id;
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
-- Functions default to PUBLIC execute: remove it explicitly.
revoke all on function public.trip_document(uuid) from public, anon, authenticated;
revoke all on function public.create_trip(jsonb) from public, anon, authenticated;
grant execute on function public.trip_document(uuid), public.create_trip(jsonb) to authenticated;
commit;
