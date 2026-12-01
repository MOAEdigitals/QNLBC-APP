-- Captures registration and removal when the runner has no pg_cron worker.
-- The migration statements and their registered commands run unchanged.
create schema cron;
create table cron.job (
  jobid bigint generated always as identity primary key,
  jobname text unique not null, schedule text not null, command text not null
);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job as job(jobname, schedule, command) values(job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid;
$$;
create function cron.unschedule(target bigint) returns boolean language sql as $$
  with removed as (delete from cron.job where jobid = target returning jobid)
  select exists(select 1 from removed);
$$;
