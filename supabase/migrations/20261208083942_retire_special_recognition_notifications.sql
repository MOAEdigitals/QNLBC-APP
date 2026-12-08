begin;

update public.notification_schedule_settings
set enabled = false
where kind = 'recognition' and enabled;

alter table public.notification_schedule_settings
  add constraint notification_special_recognition_retired check (kind <> 'recognition' or not enabled);

update public.assignment_notifications
set completed_at = coalesce(completed_at, now()), read_at = coalesce(read_at, now())
where kind = 'recognition' and (completed_at is null or read_at is null);

update qnlbc_private.push_deliveries d
set state = 'cancelled'
from public.assignment_notifications n
where n.id = d.notification_id and n.kind = 'recognition' and d.state in ('pending', 'leased');

commit;
