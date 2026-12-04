begin;
do $$ declare cname text; previous text; begin
  foreach cname in array array['assignment_notifications_kind_check','notification_target_check'] loop
    select pg_get_expr(conbin,conrelid) into strict previous from pg_constraint
      where conrelid='public.assignment_notifications'::regclass and conname=cname;
    execute format('alter table public.assignment_notifications drop constraint %I', cname);
    execute format('alter table public.assignment_notifications add constraint %I check ((%s) or (kind=''lords_supper'' and service_date is not null and setlist_id is null and slot is null and announcement_id is null and activity_id is null and birthday_id is null and recognition_id is null and anniversary_id is null and special_number_id is null))', cname, previous);
  end loop;
end $$;

create function public.lords_supper_passage() returns text language sql immutable set search_path='' as $$
select $kjv$1 Corinthians 11:23–29 (KJV)

23 For I have received of the Lord that which also I delivered unto you, That the Lord Jesus the same night in which he was betrayed took bread:

24 And when he had given thanks, he brake it, and said, Take, eat: this is my body, which is broken for you: this do in remembrance of me.

25 After the same manner also he took the cup, when he had supped, saying, This cup is the new testament in my blood: this do ye, as oft as ye drink it, in remembrance of me.

26 For as often as ye eat this bread, and drink this cup, ye do shew the Lord's death till he come.

27 Wherefore whosoever shall eat this bread, and drink this cup of the Lord, unworthily, shall be guilty of the body and blood of the Lord.

28 But let a man examine himself, and so let him eat of that bread, and drink of that cup.

29 For he that eateth and drinketh unworthily, eateth and drinketh damnation to himself, not discerning the Lord's body.$kjv$;
$$;

alter table public.personal_notes add column supper_note boolean not null default false;
create index personal_notes_active_supper on public.personal_notes(user_id) where supper_note and deleted_at is null;

create function public.open_lords_supper_note() returns public.personal_notes language plpgsql security invoker set search_path='' as $$
declare owner_id uuid := auth.uid(); result public.personal_notes;
begin
  if owner_id is null then raise exception 'Sign in to open Notes'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 11));
  select * into result from public.personal_notes where user_id=owner_id and deleted_at is null
    and (supper_note or regexp_replace(lower(title),'[^a-z]','','g') in ('lordsupper','lordssupper','thelordssupper'))
    order by supper_note desc, updated_at desc, id limit 1;
  if result.id is null then
    insert into public.personal_notes(user_id,title,body,supper_note)
      values(owner_id,'Lord’s Supper',public.lords_supper_passage(),true) returning * into result;
  end if;
  return result;
end $$;
revoke all on function public.open_lords_supper_note() from public,anon;
grant execute on function public.open_lords_supper_note() to authenticated;

create function qnlbc_private.queue_lords_supper(clock timestamptz default now()) returns void
language plpgsql security invoker set search_path='' as $$
declare local_day date := (clock at time zone 'Asia/Manila')::date;
begin
  if extract(isodow from local_day) <> 7 or extract(day from local_day) > 7
     or (clock at time zone 'Asia/Manila')::time < time '07:00' then return; end if;
  with created as (
    insert into public.assignment_notifications(user_id, kind, service_date, title, body, event_key)
    select id, 'lords_supper', local_day, 'Lord’s Supper', public.lords_supper_passage(), 'lords_supper:'||local_day
    from public.profiles where active on conflict(user_id,event_key) do nothing returning id,user_id
  ) insert into qnlbc_private.push_deliveries(notification_id,device_id)
    select c.id,d.id from created c join public.push_devices d on d.user_id=c.user_id on conflict do nothing;
end $$;
revoke all on function qnlbc_private.queue_lords_supper(timestamptz) from public,anon,authenticated;
-- 23:00 UTC Saturday is 07:00 Sunday in Manila.
select cron.schedule('qnlbc-lords-supper','0 23 * * 6','select qnlbc_private.queue_lords_supper();');
commit;
