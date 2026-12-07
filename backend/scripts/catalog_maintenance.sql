-- Optional MANUAL owner maintenance AFTER 202612070001_stage6_catalog.sql.
-- RLS already hides expired/cancelled catalog entries without a scheduler.
select public.hide_ended_catalog_events();
-- If pg_cron is ALREADY installed and approved, owner may review and enable:
-- select cron.schedule('locallens-catalog-expiry','*/30 * * * *',
--                      'select public.hide_ended_catalog_events();');
-- No deletion of events, saved rows or trip references. No provider/network calls.
