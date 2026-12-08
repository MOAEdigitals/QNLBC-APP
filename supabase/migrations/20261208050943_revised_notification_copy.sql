begin;
create function qnlbc_private.revised_notification_copy()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  sent_day date := (coalesce(new.created_at,now()) at time zone 'Asia/Manila')::date;
  event_when text;
  role_name text;
  achievement text;
begin
  event_when := case new.service_date
    when sent_day then 'today'
    when sent_day+1 then 'tomorrow'
    else 'on '||to_char(new.service_date,'Mon FMDD, YYYY')
  end;
  role_name := case new.slot
    when 'presider' then 'Presider'
    when 'sunday_school' then 'Sunday School Song Leader'
    when 'worship' then 'Worship Song Leader'
    when 'program' then 'Song Leader'
  end;

  case new.kind
    when 'updated' then
      new.title := 'Your setlist date changed';
    when 'removed' then
      new.title := 'Setlist assignment removed';
      new.body := concat_ws(' ', 'You’re no longer',
        case when role_name is null then 'on the setlist' else 'assigned as '||role_name end,
        event_when)||'.';
    when 'practice' then
      if new.title='Setlist reminder' and role_name is not null then
        new.body := 'You’re the '||role_name||' today.';
      end if;
    when 'backup_setlist' then
      new.body := concat_ws(' ','You’re a backup singer',event_when)||'. Listen and rehearse.';
    when 'missing_lyrics' then
      new.body := 'Please add lyrics for '||coalesce(new.source_title,'the performer')||'’s song number.'||
        case when event_when is null then '' else ' Performance is '||event_when||'.' end;
    when 'birthday' then
      new.body := 'Let’s wish them a blessed birthday!';
    when 'anniversary' then
      if new.body='Let’s greet them a blessed wedding anniversary!' then
        new.body := 'Let’s wish them a blessed wedding anniversary!';
      end if;
    when 'recognition' then
      achievement := substring(new.body from '^Let’s celebrate (.+)!$');
      if achievement is not null then new.body := 'Recognized for '||achievement||'. Let’s celebrate!'; end if;
    else null;
  end case;
  return new;
end $$;
revoke all on function qnlbc_private.revised_notification_copy() from public,anon,authenticated;
-- Run after the metadata and scheduled reminder triggers.
create trigger zzz_revised_notification_copy
before insert or update of service_date, body on public.assignment_notifications
for each row when (new.service_date is not null and new.kind in
  ('updated','removed','practice','backup_setlist','missing_lyrics','birthday','anniversary','recognition'))
execute function qnlbc_private.revised_notification_copy();
commit;
