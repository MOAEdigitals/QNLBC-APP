-- Clearer notification wording, same-day reminders for special events and
-- backup singers, spread-out send times, and a 5-minute gap between pushes
-- that would otherwise reach the same phone at the same time.
begin;

-- 1. A same-day reminder for special events ("event_day").
alter table public.notification_schedule_settings drop constraint notification_schedule_settings_kind_check;
alter table public.notification_schedule_settings add constraint notification_schedule_settings_kind_check
  check (kind = any (array['birthday','event','event_day','prayer','sunday','practice','anniversary','recognition',
    'choir_practice','lyrics_saturday','lyrics_day']));
alter table public.notification_schedule_settings drop constraint same_day_notification_schedule;
alter table public.notification_schedule_settings add constraint same_day_notification_schedule
  check (kind <> all (array['birthday','anniversary','lyrics_saturday','lyrics_day','event_day']) or days_before = 0);
insert into public.notification_schedule_settings(kind, enabled, local_time, days_before, weekdays)
values ('event_day', true, '08:00', 0, array[0,1,2,3,4,5,6])
on conflict (kind) do nothing;

-- 2. Spread the default send times so fewer reminders start together:
--    Sun 6:00 service, 7:00 birthdays/anniversaries, 7:30 lyrics (day),
--    8:00 events today, Sat 9:00 choir practice, Sat 10:00 setlist for tomorrow,
--    Wed 4:00 PM prayer meeting, Sat 4:30 PM lyrics, 6:00 PM events tomorrow.
update public.notification_schedule_settings set local_time = '10:00'
  where kind = 'practice' and local_time = '09:00';
update public.notification_schedule_settings set local_time = '18:00'
  where kind = 'event' and local_time = '08:00' and days_before = 1;

-- 3. Same-day reminders for special events.
create function qnlbc_private.queue_event_day_reminders(clock timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare added integer;
begin
  if not qnlbc_private.reminder_due('event_day', clock) then return 0; end if;
  -- When the advance reminder is already set to "On the day", it covers today.
  if coalesce((select days_before from public.notification_schedule_settings where kind = 'event'), 1) = 0 then return 0; end if;
  with created as (
    insert into public.assignment_notifications(user_id, kind, activity_id, service_date, title, body, event_key)
    select p.id, 'event', a.id, a.activity_date, a.title, '', 'event-day:' || a.id::text || ':' || a.activity_date::text
    from public.church_activities a cross join public.profiles p
    where p.active and a.activity_date = (clock at time zone 'Asia/Manila')::date
      and a.title !~* '(prayer\s*meeting|midweek\s*prayer|sunday\s*service|(song\s*leaders?|choir).*practice|practice.*(song\s*leaders?|choir)|saturday.*practice)'
      and qnlbc_private.service_end(a.activity_date, a.title) > clock
    on conflict (user_id, event_key) do nothing returning id, user_id
  ), queued as (
    insert into qnlbc_private.push_deliveries(notification_id, device_id)
    select c.id, d.id from created c join public.push_devices d on d.user_id = c.user_id
    on conflict do nothing returning id
  ) select count(*) into added from created;
  return added;
end $$;
revoke all on function qnlbc_private.queue_event_day_reminders(timestamptz) from public, anon, authenticated;

create or replace function qnlbc_private.queue_configured_notifications()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform qnlbc_private.queue_service_reminders();
  perform qnlbc_private.queue_practice_reminders();
  perform qnlbc_private.queue_calendar_reminders();
  perform qnlbc_private.queue_event_day_reminders();
  perform qnlbc_private.queue_scheduled_announcements();
  perform qnlbc_private.queue_recognition_reminders();
  perform qnlbc_private.queue_missing_lyrics_reminders();
  perform qnlbc_private.queue_choir_practice_reminders();
end $$;

-- 4. Backup singers get the same day-before and same-day reminders as the leaders.
create or replace function qnlbc_private.queue_practice_reminders(clock timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  local_day date := (clock at time zone 'Asia/Manila')::date;
  advance_day date;
  due_today boolean;
  service public.setlists;
  person record;
  key_prefix text;
  count_before bigint;
begin
  if qnlbc_private.reminder_due('practice', clock) then
    advance_day := qnlbc_private.reminder_day('practice', clock);
  end if;
  due_today := qnlbc_private.reminder_due('sunday', clock)
    and clock < qnlbc_private.service_end(local_day, '', 'sunday');
  if advance_day is null and not due_today then return 0; end if;

  select count(*) into count_before from public.assignment_notifications where kind = 'practice';
  for service in select * from public.setlists
    where deleted_at is null and coalesce(type, 'sunday') = 'sunday' and extract(isodow from service_date) = 7
      and (service_date = advance_day or (due_today and service_date = local_day))
  loop
    key_prefix := case when service.service_date = local_day then 'service-day:' else 'practice:' end;
    for person in select * from qnlbc_private.assignment_people(service) loop
      perform qnlbc_private.queue_assignment_notification(person.member_id, service.id, 'practice', person.slot, service.service_date,
        key_prefix || service.id::text || ':' || service.service_date::text || ':' || person.slot || ':' || person.member_id::text);
    end loop;

    with created as (
      insert into public.assignment_notifications(user_id, setlist_id, kind, service_date, title, body, event_key)
      select p.id, service.id, 'backup_setlist', service.service_date, 'Backup singer reminder', '',
        case when service.service_date = local_day then 'backup-day:' else 'backup-practice:' end
          || service.id::text || ':' || service.service_date::text || ':' || p.id::text
      from qnlbc_private.backup_singer_notification_recipients r
      join public.profiles p on p.id = r.user_id and p.active
      where p.directory_member_id is null
        or p.directory_member_id not in (select who.member_id from qnlbc_private.assignment_people(service) who)
      on conflict (user_id, event_key) do nothing returning id, user_id
    )
    insert into qnlbc_private.push_deliveries(notification_id, device_id)
    select c.id, d.id from created c join public.push_devices d on d.user_id = c.user_id
    on conflict do nothing;
  end loop;
  return (select count(*) from public.assignment_notifications where kind = 'practice') - count_before;
end $$;

-- 5. Final wording. Runs after the older copy triggers (trigger names fire in order).
create function qnlbc_private.sunday_service_time(service_day date)
returns time language sql stable set search_path = '' as $$
  select activity_time from public.church_activities
  where activity_date = service_day and title ~* 'sunday\s*service' and activity_time is not null
  order by activity_time limit 1;
$$;
revoke all on function qnlbc_private.sunday_service_time(date) from public, anon, authenticated;

create function qnlbc_private.clearer_notification_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sent_day date := (coalesce(new.created_at, now()) at time zone 'Asia/Manila')::date;
  day_word text;
  date_label text := to_char(new.service_date, 'Dy, Mon FMDD');
  key text := split_part(coalesce(new.event_key, ''), ':', 1);
  activity record;
  at_time text := '';
  details text;
  role_name text;
begin
  day_word := case new.service_date when sent_day then 'today' when sent_day + 1 then 'tomorrow' end;

  if new.kind = 'event' then
    select title, activity_time, description into activity from public.church_activities where id = new.activity_id;
    if not found then return new; end if;
    if activity.activity_time is not null then at_time := ' at ' || to_char(activity.activity_time, 'FMHH12:MI AM'); end if;
    details := nullif(btrim(coalesce(activity.description, '')), '');
    if key = 'service' and activity.title ~* 'sunday\s*service' then
      new.title := activity.title || ' ' || coalesce(day_word, 'on ' || date_label);
      new.body := case when day_word = 'today' and at_time <> '' then 'Starts' || at_time || '. '
        when day_word = 'today' then '' else date_label || at_time || '. ' end || 'See you at church!';
    elsif key = 'service' then
      new.title := activity.title || ' ' || coalesce(day_word, 'on ' || date_label);
      new.body := date_label || at_time || '. Let’s pray together!';
    elsif key = 'choir_practice' then
      new.title := activity.title || ' ' || coalesce(day_word, 'on ' || date_label);
      new.body := case when at_time <> '' then 'Starts' || at_time || '. ' else '' end || 'Practice for Sunday’s service. See you!';
    else
      new.title := case day_word when 'today' then 'Today: ' when 'tomorrow' then 'Tomorrow: ' else 'Coming up: ' end || activity.title;
      new.body := date_label || at_time || '. See you there!' || coalesce(' ' || details, '');
    end if;

  elsif new.kind = 'practice' then
    role_name := coalesce(case new.slot
      when 'presider' then 'Presider'
      when 'sunday_school' then 'Sunday School Song Leader'
      when 'worship' then 'Worship Song Leader'
      when 'program' then 'Song Leader' end, 'Song Leader');
    select coalesce(' at ' || to_char(qnlbc_private.sunday_service_time(new.service_date), 'FMHH12:MI AM'), '') into at_time;
    if day_word = 'today' then
      new.title := 'You’re serving today!';
      new.body := role_name || ' · Sunday Service' || at_time || '. God bless!';
    elsif day_word = 'tomorrow' then
      new.title := 'You’re on tomorrow’s setlist!';
      new.body := role_name || ' · Sunday Service, ' || to_char(new.service_date, 'Mon FMDD') || at_time || '. Tap to view the songs.';
    else
      new.title := 'You’re on the setlist on ' || date_label;
      new.body := role_name || ' · Sunday Service' || at_time || '. Tap to view the songs.';
    end if;

  elsif new.kind = 'backup_setlist' then
    select coalesce(' at ' || to_char(qnlbc_private.sunday_service_time(new.service_date), 'FMHH12:MI AM'), '') into at_time;
    if key = 'backup-day' then
      new.title := 'You’re singing backup today!';
      new.body := 'Sunday Service' || at_time || '. God bless!';
    elsif key = 'backup-practice' then
      new.title := 'You’re singing backup ' || coalesce(nullif(day_word, 'today'), 'on ' || date_label);
      new.body := 'Sunday Service' || at_time || '. Tap to review the songs.';
    else
      new.title := 'You’re a backup singer ' || coalesce(day_word, 'on ' || date_label);
      new.body := 'The setlist is ready. Listen and rehearse.';
    end if;

  elsif new.kind = 'missing_lyrics' then
    new.title := 'Lyrics needed: ' || coalesce(nullif(btrim(new.source_title), '') || '’s song number', 'song number');
    new.body := 'Performance is ' || case when day_word is null then 'on ' || date_label
      else day_word || ' (' || date_label || ')' end || '. Please add the lyrics so AVP can project them.';
  end if;
  return new;
end $$;
revoke all on function qnlbc_private.clearer_notification_copy() from public, anon, authenticated;

create trigger zzzz_clearer_notification_copy
before insert or update of service_date, body on public.assignment_notifications
for each row when (new.service_date is not null and new.kind in ('event','practice','backup_setlist','missing_lyrics'))
execute function qnlbc_private.clearer_notification_copy();

-- 6. Pushes for the same phone go out at least 5 minutes apart.
-- Announcements written by an admin still go out right away.
alter table qnlbc_private.push_deliveries add column planned_at timestamptz;
create index push_deliveries_device_planned_idx on qnlbc_private.push_deliveries(device_id, planned_at)
  where planned_at is not null;

create function qnlbc_private.space_push_deliveries()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  notification_kind text;
  latest timestamptz;
begin
  new.planned_at := greatest(coalesce(new.available_at, now()), now());
  select kind into notification_kind from public.assignment_notifications where id = new.notification_id;
  if notification_kind = 'announcement' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('push-spacing:' || new.device_id::text, 0));
  select max(planned_at) into latest from qnlbc_private.push_deliveries
    where device_id = new.device_id and planned_at > new.planned_at - interval '5 minutes' and state <> 'cancelled';
  if latest is not null then
    new.planned_at := latest + interval '5 minutes';
    new.available_at := new.planned_at;
  end if;
  return new;
end $$;
revoke all on function qnlbc_private.space_push_deliveries() from public, anon, authenticated;

create trigger space_push_deliveries
before insert on qnlbc_private.push_deliveries
for each row execute function qnlbc_private.space_push_deliveries();

commit;
