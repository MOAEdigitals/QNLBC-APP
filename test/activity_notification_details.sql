begin;
do $$
declare
  recipient uuid := (select id from public.profiles where active limit 1);
  event_day date := (now() at time zone 'Asia/Manila')::date;
  service_id uuid := gen_random_uuid();
  meeting_id uuid := gen_random_uuid();
  test_setlist_id uuid := gen_random_uuid();
begin
  insert into public.church_activities(id,title,activity_date,activity_time) values
    (service_id,'Sunday Service',event_day,'09:00'),
    (meeting_id,'Prayer Meeting',event_day+1,null);
  insert into public.assignment_notifications(user_id,kind,activity_id,service_date,title,body,event_key)
  values (recipient,'event',service_id,event_day,'Placeholder','','test-activity:'||service_id),
         (recipient,'event',meeting_id,event_day+1,'Placeholder','','test-activity:'||meeting_id);
  assert exists(select from public.assignment_notifications where activity_id=service_id
    and title='Sunday Service' and body='Sunday Service is scheduled today at 9:00 AM.' and expires_at is not null);
  assert exists(select from public.assignment_notifications where activity_id=meeting_id
    and title='Prayer Meeting' and body='Prayer Meeting is scheduled tomorrow.');
  insert into public.setlists(id,service_date,presider) values(test_setlist_id,event_day,'Test');
  insert into public.assignment_notifications(user_id,kind,setlist_id,slot,service_date,title,body,event_key)
    values(recipient,'practice',test_setlist_id,'worship',event_day,'Placeholder','','test-setlist:'||test_setlist_id);
  assert exists(select from public.assignment_notifications where event_key='test-setlist:'||test_setlist_id
    and title='Setlist reminder' and body='You are the Worship Song Leader today.');
  insert into public.assignment_notifications(user_id,kind,setlist_id,slot,service_date,title,body,event_key,created_at)
    values(recipient,'practice',test_setlist_id,'worship',event_day,'Placeholder','','test-advance:'||test_setlist_id,
      ((event_day-1)+time '09:00') at time zone 'Asia/Manila');
  perform qnlbc_private.refresh_notification_completion();
  assert exists(select from public.assignment_notifications where event_key='test-advance:'||test_setlist_id
    and expires_at=(event_day::timestamp at time zone 'Asia/Manila') and completed_at is not null and read_at is not null);
end $$;
rollback;
