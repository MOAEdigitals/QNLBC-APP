begin;
do $$ declare members int; begin
  select count(*) into members from public.profiles where active;
  assert members > 0;
  perform qnlbc_private.queue_lords_supper('2026-12-13 07:00+08');
  perform qnlbc_private.queue_lords_supper('2026-12-06 06:59+08');
  assert not exists(select from public.assignment_notifications where kind='lords_supper');
  perform qnlbc_private.queue_lords_supper('2026-12-06 07:00+08');
  perform qnlbc_private.queue_lords_supper('2026-12-06 07:01+08');
  assert (select count(*)=members from public.assignment_notifications where kind='lords_supper' and body=public.lords_supper_passage());
  assert exists(select from cron.job where jobname='qnlbc-lords-supper' and schedule='0 23 * * 6');
end $$;
select set_config('request.jwt.claim.sub',(select id::text from public.profiles where active order by id limit 1),true);
set local role authenticated;
do $$ declare original public.personal_notes; opened public.personal_notes; begin
  insert into public.personal_notes(user_id,title,body) values(auth.uid(),'Lord Supper','My service notes') returning * into original;
  opened := public.open_lords_supper_note();
  assert opened.id=original.id and opened.body='My service notes';
  update public.personal_notes set deleted_at=now() where id=original.id;
  opened := public.open_lords_supper_note();
  assert opened.id<>original.id and opened.body=public.lords_supper_passage() and opened.user_id=auth.uid();
  assert (public.open_lords_supper_note()).id=opened.id;
end $$;
rollback;
