begin;
create function qnlbc_private.activity_notification_details()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
  activity record;
  local_day date := (now() at time zone 'Asia/Manila')::date;
  schedule text;
begin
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
  new.body := activity.title||' is scheduled '||schedule||'.';
  return new;
end $$;

revoke all on function qnlbc_private.activity_notification_details() from public,anon,authenticated;
-- This runs after notification_metadata, which also sets expiration.
create trigger zz_activity_notification_details
before insert or update of service_date on public.assignment_notifications
for each row when (new.kind='event' and new.activity_id is not null and new.service_date is not null)
execute function qnlbc_private.activity_notification_details();
commit;
