begin;
do $$
declare
  recognition_day date;
  anniversary_day date;
begin
  assert exists (select from public.notification_schedule_settings where kind='recognition' and not enabled);
  begin
    update public.notification_schedule_settings set enabled=true where kind='recognition';
    raise exception 'Legacy clients can turn retired reminders back on';
  exception when check_violation then
    null;
  end;
  assert exists (select from public.recognitions where name='Synthetic person' and deleted_at is null);
  assert not exists (
    select from qnlbc_private.push_deliveries p
    join public.assignment_notifications n on n.id=p.notification_id
    where n.kind='recognition' and p.state in ('pending','leased')
  );
  assert not exists (
    select from public.assignment_notifications where kind='recognition' and (completed_at is null or read_at is null)
  );
  select recognition_date into strict recognition_day from public.recognitions where name='Synthetic person';
  assert qnlbc_private.queue_recognition_reminders((recognition_day+time '07:00') at time zone 'Asia/Manila')=0;
  select anniversary_date into strict anniversary_day from public.anniversaries where title='Synthetic event';
  update public.notification_schedule_settings set enabled=true,local_time='07:00',days_before=0,weekdays=array[0,1,2,3,4,5,6] where kind='anniversary';
  assert qnlbc_private.queue_recognition_reminders((anniversary_day+time '07:00') at time zone 'Asia/Manila')>0;
end;
$$;
rollback;
