-- Read-only metadata audit. No DDL, DML or private user rows.
select jsonb_build_object(
 'stage6_columns_present', (select count(*)=9 from information_schema.columns where table_schema='public' and table_name='events' and column_name in ('source','external_id','event_category','country_code','updated_at','expires_at','event_status','event_payload','is_published')),
 'trip_event_column_present', exists(select 1 from information_schema.columns where table_schema='public' and table_name='trip_stops' and column_name='event_id'),
 'role_attributes', (select jsonb_agg(jsonb_build_object('role',rolname,'superuser',rolsuper,'bypass_rls',rolbypassrls)) from pg_roles where rolname in ('anon','authenticated')),
 'column_grants', (select jsonb_agg(jsonb_build_object('table',table_name,'column',column_name,'role',grantee,'privilege',privilege_type)) from information_schema.column_privileges where table_schema='public' and table_name in ('events','saved_events','trips','trip_days','trip_stops') and grantee in ('anon','authenticated','PUBLIC')),
 'tables', (select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity)
   order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in ('events','saved_events','trips','trip_days','trip_stops','places')),
 'columns', (select jsonb_agg(jsonb_build_object('table',table_name,'name',column_name,
   'type',udt_name,'nullable',is_nullable,'default',column_default) order by table_name,ordinal_position)
   from information_schema.columns where table_schema='public'
     and table_name in ('events','saved_events','trips','trip_days','trip_stops','places')),
 'constraints', (select jsonb_agg(jsonb_build_object('table',t.relname,'type',k.contype,
   'definition',pg_get_constraintdef(k.oid)) order by t.relname,k.conname)
   from pg_constraint k join pg_class t on t.oid=k.conrelid
   join pg_namespace n on n.oid=t.relnamespace where n.nspname='public'
     and t.relname in ('events','saved_events','trips','trip_days','trip_stops','places')),
 'indexes', (select jsonb_agg(jsonb_build_object('table',tablename,'definition',indexdef)
   order by tablename,indexname) from pg_indexes where schemaname='public'
     and tablename in ('events','saved_events','trips','trip_days','trip_stops','places')),
 'policies', (select jsonb_agg(jsonb_build_object('table',tablename,'name',policyname,
    'roles',roles,'permissive',permissive,'command',cmd,'using',qual,'check',with_check) order by tablename,policyname)
    from pg_policies where schemaname='public' and tablename in ('events','saved_events','trips','trip_days','trip_stops','places')),
 'grants', (select jsonb_agg(jsonb_build_object('table',table_name,'role',grantee,'privilege',privilege_type)
    order by table_name,grantee,privilege_type) from information_schema.table_privileges
    where table_schema='public' and table_name in ('events','saved_events','trips','trip_days','trip_stops','places')
      and grantee in ('anon','authenticated','PUBLIC')),
 'functions', (select jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
    'invoker',not p.prosecdef,'settings',p.proconfig,
    'definition',pg_get_functiondef(p.oid),
    'body_md5',md5(btrim(regexp_replace(p.prosrc,'[[:space:]]+',' ','g'))),
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE')) order by p.proname)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
      and p.proname in ('create_trip','update_trip','trip_document','prune_ticketmaster_events','hide_ended_catalog_events'))
) as stage6_schema_audit;
