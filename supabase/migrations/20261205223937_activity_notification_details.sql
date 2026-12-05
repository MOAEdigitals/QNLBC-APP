begin;
create function qnlbc_private.scheduled_notification_details()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  activity record;
  local_day date := (now() at time zone 'Asia/Manila')::date;
  schedule text;
  role_name text;
  sent_day date := (coalesce(new.created_at,now()) at time zone 'Asia/Manila')::date;
begin
  if new.kind='practice' then
    if sent_day<new.service_date then
      new.expires_at := (sent_day+1)::timestamp at time zone 'Asia/Manila';
    elsif new.service_date=local_day then
      role_name := case new.slot
        when 'presider' then 'Presider'
        when 'sunday_school' then 'Sunday School Song Leader'
        when 'worship' then 'Worship Song Leader'
        when 'program' then 'Song Leader'
      end;
      new.title := 'Setlist reminder';
      new.body := case when role_name is null then 'You are on today’s setlist.'
        else 'You are the '||role_name||' today.' end;
    end if;
    return new;
  end if;

  select title, activity_time into activity
    from public.church_activities where id=new.activity_id;
  if not found then return new; end if;

  schedule := case new.service_date
    when local_day then 'today'
    when local_day+1 then 'tomorrow'
    else 'on '||to_char(new.service_date,'Mon FMDD, YYYY')
  end;
  if activity.activity_time is not null then
    schedule := schedule||' at '||to_char(activity.activity_time,'FMHH12:MI AM');
  end if;
  new.title := activity.title;
  new.body := upper(left(schedule,1))||substr(schedule,2)||'.';
  return new;
end $$;

revoke all on function qnlbc_private.scheduled_notification_details() from public,anon,authenticated;
-- This runs after notification_metadata, which also sets expiration.
create trigger zz_scheduled_notification_details
before insert or update of service_date on public.assignment_notifications
for each row when (new.service_date is not null and (new.kind='practice' or (new.kind='event' and new.activity_id is not null)))
execute function qnlbc_private.scheduled_notification_details();
-- Keep the configured advance reminder and add a separate day-of reminder
-- at the configured Sunday Service reminder time.
create or replace function qnlbc_private.queue_practice_reminders(clock timestamptz default now())
returns integer language plpgsql security definer set search_path='' as $$
declare
  local_day date := (clock at time zone 'Asia/Manila')::date;
  advance_day date;
  due_today boolean;
  service public.setlists;
  person record;
  key_prefix text;
  count_before bigint;
begin
  if qnlbc_private.reminder_due('practice',clock) then
    advance_day := qnlbc_private.reminder_day('practice',clock);
  end if;
  due_today := qnlbc_private.reminder_due('sunday',clock)
    and clock < qnlbc_private.service_end(local_day,'','sunday');
  if advance_day is null and not due_today then return 0; end if;

  select count(*) into count_before from public.assignment_notifications where kind='practice';
  for service in select * from public.setlists
    where deleted_at is null and coalesce(type,'sunday')='sunday' and extract(isodow from service_date)=7
      and (service_date=advance_day or (due_today and service_date=local_day))
  loop
    key_prefix := case when service.service_date=local_day then 'service-day:' else 'practice:' end;
    for person in select * from qnlbc_private.assignment_people(service) loop
      perform qnlbc_private.queue_assignment_notification(person.member_id,service.id,'practice',person.slot,service.service_date,
        key_prefix||service.id::text||':'||service.service_date::text||':'||person.slot||':'||person.member_id::text);
    end loop;
  end loop;
  return (select count(*) from public.assignment_notifications where kind='practice')-count_before;
end $$;
-- Advance reminders belong to their delivery day, even though they link to Sunday's service.
update public.assignment_notifications
set expires_at = (((created_at at time zone 'Asia/Manila')::date+1)::timestamp at time zone 'Asia/Manila')
where kind='practice' and (created_at at time zone 'Asia/Manila')::date<service_date;

create or replace function qnlbc_private.refresh_notification_completion()
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.assignment_notifications set completed_at=now()
  where completed_at is null and expires_at<=now();
  update public.assignment_notifications set read_at=now()
  where kind='practice' and read_at is null and completed_at is not null and expires_at<=now();
  update qnlbc_private.push_deliveries q set state='cancelled' from public.assignment_notifications n
  where n.id=q.notification_id and n.completed_at is not null and q.state in ('pending','leased');
end $$;
select qnlbc_private.refresh_notification_completion();
commit;
