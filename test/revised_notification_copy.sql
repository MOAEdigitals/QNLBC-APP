begin;
do $$
declare
  recipient uuid := (select id from public.profiles where active limit 1);
  today date := (now() at time zone 'Asia/Manila')::date;
  notice_id uuid;
  song_number_id uuid := gen_random_uuid();
  target_setlist uuid := gen_random_uuid();
begin
  insert into public.setlists(id, service_date, presider) values(target_setlist,today,'Test');
  insert into public.assignment_notifications(user_id,kind,setlist_id,slot,service_date,title,body,event_key)
    values(recipient,'removed',target_setlist,'worship',today,'Old title','','test-removed:'||target_setlist)
    returning id into notice_id;
  assert (select title='Setlist assignment removed' and body='You’re no longer assigned as Worship Song Leader today.'
    from public.assignment_notifications where id=notice_id);
  insert into public.special_numbers(id,scheduled_date,performer_name) values(song_number_id,today+2,'Test Choir');
  insert into public.assignment_notifications(user_id,kind,special_number_id,service_date,title,body,event_key)
    values(recipient,'missing_lyrics',song_number_id,today+2,'Lyrics needed','','test-lyrics:'||song_number_id)
    returning id into notice_id;
  assert (select body='Please add lyrics for Test Choir’s song number. Performance is on '||to_char(today+2,'Mon FMDD, YYYY')||'.'
    from public.assignment_notifications where id=notice_id);
  update public.assignment_notifications set body='Old lyrics wording' where id=notice_id;
  assert (select body like 'Please add lyrics%' from public.assignment_notifications where id=notice_id);
end $$;
rollback;
