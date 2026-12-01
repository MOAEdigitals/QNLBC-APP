begin;
do $$
begin
  assert (select count(*) = 3 from cron.job
    where jobname in ('qnlbc-configured-reminders', 'qnlbc-notification-completion', 'qnlbc-purge-expired-notes')),
    'Expected scheduled jobs were not registered';
  assert not exists(select 1 from cron.job where jobname in ('qnlbc-birthday-reminders','qnlbc-event-reminders')),
    'Replaced reminder schedules were left active';
  assert exists(select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assignment_notifications'),
    'The notification table was not registered for Realtime';
  assert not has_function_privilege('anon', 'public.save_practice_atomic(uuid,bigint,jsonb,jsonb,jsonb)', 'execute'),
    'Anonymous role can call the Practice save RPC';
end;
$$;

insert into public.sermon_outlines(id, author_id, service_date, title, preacher, outline, status, attachments)
values ('cd270000-0000-0000-0000-000000000020', 'cd270000-0000-0000-0000-000000000001',
  '2099-06-07', 'Synthetic draft', 'Synthetic speaker', 'Test outline', 'draft',
  '[{"kind":"pdf","path":"cd270000-0000-0000-0000-000000000001/cd270000-0000-0000-0000-000000000020/fixture.pdf","name":"fixture.pdf"}]');
insert into storage.objects(bucket_id, name)
values ('sermon-files', 'cd270000-0000-0000-0000-000000000001/cd270000-0000-0000-0000-000000000020/fixture.pdf');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000002', true);
do $$ begin
  assert not exists(select 1 from storage.objects), 'Another account can read a draft attachment';
end; $$;
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000001', true);
do $$ begin
  assert exists(select 1 from storage.objects), 'The draft owner cannot read their attachment';
end; $$;
update public.sermon_outlines set status = 'published' where id = 'cd270000-0000-0000-0000-000000000020';
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000002', true);
do $$ begin
  assert exists(select 1 from storage.objects), 'A member cannot read a published attachment';
end; $$;
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000003', true);
do $$ begin
  assert not exists(select 1 from storage.objects), 'An inactive account can read a published attachment';
end; $$;
reset role;

insert into public.special_numbers(id, scheduled_date, performer_name)
values ('cd270000-0000-0000-0000-000000000030', '2099-06-07', 'Synthetic performer');
do $$
declare day date := '2099-06-07'; recipients integer;
begin
  assert qnlbc_private.queue_missing_lyrics_reminders((day + time '07:29') at time zone 'Asia/Manila') = 0,
    'Missing-lyrics reminder ran early';
  select count(*) into recipients from public.profiles p where p.active and
    (p.role = 'admin' or exists(select 1 from qnlbc_private.avp_lyrics_recipients r where r.user_id = p.id));
  assert qnlbc_private.queue_missing_lyrics_reminders((day + time '07:30') at time zone 'Asia/Manila') = recipients,
    'Missing-lyrics reminder missed an authorized recipient';
  assert qnlbc_private.queue_missing_lyrics_reminders((day + time '07:30') at time zone 'Asia/Manila') = 0,
    'Missing-lyrics reminder was duplicated';
end;
$$;

rollback;
