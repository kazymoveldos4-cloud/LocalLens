-- Manual owner setup only. Not executed by the application or migrations.
-- Before storing provider content, arrange this local-DB-only retention job.
-- If pg_cron is already installed and approved in the project, review and run:
-- select cron.schedule('locallens-events-retention','*/15 * * * *',
--   'select public.prune_ticketmaster_events();');
-- Otherwise run the next statement regularly from an administrative process.
select public.prune_ticketmaster_events();
-- For an owner-requested removal: unpublish and redact the specific source/external_id
-- promptly, retaining only its UUID/identity and references. Never delete user trips/saves.
