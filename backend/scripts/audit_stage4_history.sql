-- Read-only metadata audit. No DDL, DML or private message contents.
select jsonb_build_object(
 'tables', (select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity)
   order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname in ('ai_conversations','ai_messages')),
 'columns', (select jsonb_agg(jsonb_build_object('table',table_name,'name',column_name,
   'type',udt_name,'nullable',is_nullable,'default',column_default) order by table_name,ordinal_position)
   from information_schema.columns where table_schema='public'
     and table_name in ('ai_conversations','ai_messages')),
 'constraints', (select jsonb_agg(jsonb_build_object('table',t.relname,'type',k.contype,
   'definition',pg_get_constraintdef(k.oid)) order by t.relname,k.conname)
   from pg_constraint k join pg_class t on t.oid=k.conrelid
   join pg_namespace n on n.oid=t.relnamespace where n.nspname='public'
     and t.relname in ('ai_conversations','ai_messages')),
 'indexes', (select jsonb_agg(jsonb_build_object('table',tablename,'definition',indexdef)
   order by tablename,indexname) from pg_indexes where schemaname='public'
     and tablename in ('ai_conversations','ai_messages')),
 'policies', (select jsonb_agg(jsonb_build_object('table',tablename,'name',policyname,
    'roles',roles,'command',cmd,'using',qual,'check',with_check) order by tablename,policyname)
    from pg_policies where schemaname='public' and tablename in ('ai_conversations','ai_messages')),
 'grants', (select jsonb_agg(jsonb_build_object('table',table_name,'role',grantee,'privilege',privilege_type)
    order by table_name,grantee,privilege_type) from information_schema.table_privileges
    where table_schema='public' and table_name in ('ai_conversations','ai_messages')
      and grantee in ('anon','authenticated','PUBLIC')),
 'functions', (select jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
    'invoker',not p.prosecdef,'settings',p.proconfig,
    'body_md5',md5(btrim(regexp_replace(p.prosrc,'[[:space:]]+',' ','g'))),
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE')) order by p.proname)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
      and p.proname in ('ai_claim_generation','ai_complete_generation','ai_release_generation'))
) as stage4_schema_audit;
