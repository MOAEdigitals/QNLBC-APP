begin;

insert into auth.users(id,raw_user_meta_data) values
  ('ab1b1e00-0000-4000-8000-000000000001','{"username":"bible_fixture_reader","display_name":"Bible Reader"}'),
  ('ab1b1e00-0000-4000-8000-000000000002','{"username":"bible_fixture_admin","display_name":"Bible Admin"}');
update public.profiles set role='admin' where id='ab1b1e00-0000-4000-8000-000000000002';

select set_config('request.jwt.claim.sub','ab1b1e00-0000-4000-8000-000000000001',true);
set local role authenticated;
insert into public.bible_reminder_settings(enabled,local_time,language) values (true,'08:00','tl');
insert into public.bible_saved_verses(book,chapter,verse,en,tl,en_label,tl_label)
values ('JHN',3,16,'English fixture','Tagalog fixture','John 3:16','Juan 3:16');
do $$ begin
  begin
    perform public.send_bible_verse(gen_random_uuid(),'JHN.3.16','tl','test','',null);
    raise exception 'Non-admin unexpectedly sent a verse';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.bible_reminder_settings(user_id,enabled) values ('ab1b1e00-0000-4000-8000-000000000002',true);
    raise exception 'Reader unexpectedly changed another member’s settings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

insert into public.bible_reminder_settings(user_id,enabled,local_time,language)
values ('ab1b1e00-0000-4000-8000-000000000002',true,'08:00','both');
insert into public.push_devices(device_id,user_id,token)
values ('ab1b1e00-0000-4000-8000-000000000003','ab1b1e00-0000-4000-8000-000000000001','fixture-bible-push-token');

do $$ begin
  assert (select count(*) = 365 from qnlbc_private.bible_daily_verses);
  assert qnlbc_private.bible_calendar_index('2028-02-29') = qnlbc_private.bible_calendar_index('2026-02-28');
  assert qnlbc_private.bible_calendar_index('2028-03-01') = qnlbc_private.bible_calendar_index('2026-03-01');
  assert exists(select from cron.job where jobname='qnlbc-daily-bible-verses' and schedule='* * * * *');
  perform qnlbc_private.queue_daily_bible_verses('2026-12-08 07:59+08');
  assert not exists(select from public.assignment_notifications where kind='bible_verse');
  perform qnlbc_private.queue_daily_bible_verses('2026-12-08 08:00+08');
  perform qnlbc_private.queue_daily_bible_verses('2026-12-08 08:01+08');
  assert (select count(*) = 2 from public.assignment_notifications where kind='bible_verse');
  assert (select count(*)=1 from qnlbc_private.push_deliveries d join public.assignment_notifications n on n.id=d.notification_id where n.kind='bible_verse');
  assert (select bible_reference='JHN.3.16' and body like '%Tagalog fixture%' and body not like '%English fixture%'
    from public.assignment_notifications where user_id='ab1b1e00-0000-4000-8000-000000000001' and kind='bible_verse');
  assert exists(select from public.assignment_notifications where user_id='ab1b1e00-0000-4000-8000-000000000002' and kind='bible_verse'
    and bible_language='both' and body like '%(Tagalog)%' and body like '%(KJV)%');
end $$;

select set_config('request.jwt.claim.sub','ab1b1e00-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$ declare request_id uuid := gen_random_uuid(); begin
  assert (select count(*) = 0 from public.bible_saved_verses);
  assert public.send_bible_verse(request_id,'JHN.3.16','en','Bible verse text','Note',
    array['ab1b1e00-0000-4000-8000-000000000001'::uuid]) = 1;
  assert public.send_bible_verse(request_id,'JHN.3.16','en','Bible verse text','Note',
    array['ab1b1e00-0000-4000-8000-000000000001'::uuid]) = 0;
end $$;
reset role;
do $$ begin
  assert exists(select from public.assignment_notifications where user_id='ab1b1e00-0000-4000-8000-000000000001'
    and bible_reference='JHN.3.16' and body = E'Note\n\nBible verse text');
end $$;
rollback;
