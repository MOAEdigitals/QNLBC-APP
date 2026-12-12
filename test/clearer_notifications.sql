begin;
do $$
declare
  recipient uuid := (select id from public.profiles where active limit 1);
  today date := (now() at time zone 'Asia/Manila')::date;
  fellowship uuid := gen_random_uuid();
  service uuid := gen_random_uuid();
  prayer uuid := gen_random_uuid();
  practice uuid := gen_random_uuid();
  target_setlist uuid := gen_random_uuid();
  song_number uuid := gen_random_uuid();
  device uuid := gen_random_uuid();
  first_at timestamptz;
  second_at timestamptz;
  notice uuid;
begin
  insert into public.church_activities(id,title,activity_date,activity_time,description) values
    (fellowship,'Ladies Fellowship',today+1,'15:00','Bring a dish.'),
    (service,'Sunday Service',today,'08:00',null),
    (prayer,'Midweek Prayer Meeting',today,null,null),
    (practice,'Song Leaders & Choir Practice',today,null,null);
  insert into public.assignment_notifications(user_id,kind,activity_id,service_date,title,body,event_key) values
    (recipient,'event',fellowship,today+1,'x','','event:'||fellowship),
    (recipient,'event',service,today,'x','','service:'||service),
    (recipient,'event',prayer,today,'x','','service:'||prayer),
    (recipient,'event',practice,today,'x','','choir_practice:'||practice);
  assert (select title='Tomorrow: Ladies Fellowship'
      and body=to_char(today+1,'Dy, Mon FMDD')||' at 3:00 PM. See you there! Bring a dish.'
    from public.assignment_notifications where event_key='event:'||fellowship), 'event day-before copy';
  assert (select title='Sunday Service today' and body='Starts at 8:00 AM. See you at church!'
    from public.assignment_notifications where event_key='service:'||service), 'Sunday Service copy';
  assert (select title='Midweek Prayer Meeting today' and body=to_char(today,'Dy, Mon FMDD')||'. Let’s pray together!'
    from public.assignment_notifications where event_key='service:'||prayer), 'prayer meeting copy';
  assert (select title='Song Leaders & Choir Practice today' and body='Practice for Sunday’s service. See you!'
    from public.assignment_notifications where event_key='choir_practice:'||practice), 'choir practice copy';

  insert into public.setlists(id,service_date,presider) values(target_setlist,today,'Test');
  insert into public.assignment_notifications(user_id,kind,setlist_id,slot,service_date,title,body,event_key)
    values(recipient,'practice',target_setlist,'presider',today,'x','','service-day:'||target_setlist);
  assert (select title='You’re serving today!' and body='Presider · Sunday Service at 8:00 AM. God bless!'
    from public.assignment_notifications where event_key='service-day:'||target_setlist), 'serving today copy';
  insert into public.assignment_notifications(user_id,kind,setlist_id,service_date,title,body,event_key)
    values(recipient,'backup_setlist',target_setlist,today,'x','','backup-day:'||target_setlist);
  assert (select title='You’re singing backup today!' and body='Sunday Service at 8:00 AM. God bless!'
    from public.assignment_notifications where event_key='backup-day:'||target_setlist), 'backup today copy';

  insert into public.special_numbers(id,scheduled_date,performer_name) values(song_number,today+1,'Test Choir');
  insert into public.assignment_notifications(user_id,kind,special_number_id,service_date,title,body,event_key)
    values(recipient,'missing_lyrics',song_number,today+1,'x','','lyrics:'||song_number);
  assert (select title='Lyrics needed: Test Choir’s song number'
      and body='Performance is tomorrow ('||to_char(today+1,'Dy, Mon FMDD')||'). Please add the lyrics so AVP can project them.'
    from public.assignment_notifications where event_key='lyrics:'||song_number), 'lyrics copy';

  -- Pushes to the same phone are spaced 5 minutes apart; announcements are not held back.
  insert into public.push_devices(device_id,user_id,token) values(device,recipient,repeat('t',30));
  insert into qnlbc_private.push_deliveries(notification_id,device_id)
    select id,(select id from public.push_devices where device_id=device) from public.assignment_notifications
    where event_key in ('service:'||service,'service-day:'||target_setlist);
  select min(available_at),max(available_at) into first_at,second_at from qnlbc_private.push_deliveries q
    join public.push_devices d on d.id=q.device_id where d.device_id=device;
  assert second_at-first_at>=interval '5 minutes', 'same-time pushes are spaced';
  insert into public.admin_announcements(id,sender_id,title,body) values(device,recipient,'Notice','Body');
  insert into public.assignment_notifications(user_id,kind,title,body,event_key,announcement_id)
    values(recipient,'announcement','Notice','Body','test-announcement:'||device,device) returning id into notice;
  insert into qnlbc_private.push_deliveries(notification_id,device_id)
    values(notice,(select id from public.push_devices where device_id=device));
  assert (select available_at<=now() from qnlbc_private.push_deliveries where notification_id=notice), 'announcements go out at once';
end $$;
rollback;
