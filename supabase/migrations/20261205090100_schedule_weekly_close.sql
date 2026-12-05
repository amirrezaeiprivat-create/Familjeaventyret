-- Only the DB scheduler runs this job. The cutoff is checked in Stockholm
-- time inside Postgres, so the schedule needs no daylight-saving changes.
create extension if not exists pg_cron;
select cron.schedule('familjeaventyret-close-weeks', '* * * * *',
  'select public.process_automatic_weeks();');
