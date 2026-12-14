-- Dec 14 (Marius): admins can see what was deleted, by whom and when, and restore it.
-- Also lets an admin change another member's profile picture.
begin;

-- Admin check (same rule as public.is_admin on the live project; that helper is not in the repository's migrations).
create or replace function qnlbc_private.caller_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin');
$$;
revoke all on function qnlbc_private.caller_is_admin() from public, anon;
grant execute on function qnlbc_private.caller_is_admin() to authenticated;

create table if not exists public.deletion_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid not null,
  label text not null default '',
  snapshot jsonb not null,
  deleted_by uuid references public.profiles(id) on delete set null,
  deleted_at timestamptz not null default now(),
  restored_at timestamptz,
  restored_by uuid references public.profiles(id) on delete set null
);
create index if not exists deletion_log_deleted_at_idx on public.deletion_log (deleted_at desc);
create index if not exists deletion_log_record_idx on public.deletion_log (table_name, record_id);
alter table public.deletion_log enable row level security;
revoke all on public.deletion_log from public, anon, authenticated;
drop policy if exists deletion_log_admin_read on public.deletion_log;
create policy deletion_log_admin_read on public.deletion_log for select to authenticated using ((select qnlbc_private.caller_is_admin()));
grant select on public.deletion_log to authenticated;

create or replace function qnlbc_private.deletion_label(target_table text, r jsonb)
returns text language sql immutable set search_path = '' as $$
  select left(trim(concat_ws(' · ',
    nullif(coalesce(r->>'title', r->>'song_title', r->>'name', r->>'performer_name', r->>'original_name', r->>'label', ''), ''),
    case when target_table = 'special_numbers' then nullif(r->>'performer_name', '') end,
    case when target_table = 'practice_entries' then nullif(r->>'group_name', '') end,
    case when target_table = 'choir_entries' then nullif(r->>'choir_group', '') end,
    nullif(coalesce(r->>'service_date', r->>'scheduled_date', r->>'activity_date', r->>'practice_date', r->>'target_date', r->>'recognition_date', r->>'date_visited', ''), '')
  )), 200);
$$;

create or replace function qnlbc_private.log_soft_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    insert into public.deletion_log(table_name, record_id, label, snapshot, deleted_by)
    values (tg_table_name, new.id, qnlbc_private.deletion_label(tg_table_name, to_jsonb(new)), to_jsonb(new), auth.uid());
  elsif old.deleted_at is not null and new.deleted_at is null then
    update public.deletion_log set restored_at = now(), restored_by = auth.uid()
      where table_name = tg_table_name and record_id = new.id and restored_at is null;
  end if;
  return new;
end;
$$;

create or replace function qnlbc_private.log_hard_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deletion_log(table_name, record_id, label, snapshot, deleted_by)
  values (tg_table_name, old.id, qnlbc_private.deletion_label(tg_table_name, to_jsonb(old)), to_jsonb(old), auth.uid());
  return old;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['songs','setlists','special_numbers','choir_entries','practice_entries','birthdays','anniversaries','visitors','recognitions'] loop
    continue when to_regclass(format('public.%I', t)) is null;
    execute format('drop trigger if exists zz_log_deletion on public.%I', t);
    execute format('create trigger zz_log_deletion after update of deleted_at on public.%I for each row execute function qnlbc_private.log_soft_delete()', t);
  end loop;
  foreach t in array array['church_activities','sermon_outlines'] loop
    continue when to_regclass(format('public.%I', t)) is null;
    execute format('drop trigger if exists zz_log_deletion on public.%I', t);
    execute format('create trigger zz_log_deletion after delete on public.%I for each row execute function qnlbc_private.log_hard_delete()', t);
  end loop;
end $$;

create or replace function public.list_deletion_log(max_rows integer default 200)
returns table(id bigint, table_name text, record_id uuid, label text, deleted_at timestamptz, deleted_by uuid,
  deleted_by_name text, restored_at timestamptz, restored_by_name text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.table_name, l.record_id, l.label, l.deleted_at, l.deleted_by,
    coalesce(nullif(p.full_name, ''), nullif(p.display_name, ''), p.username),
    l.restored_at, coalesce(nullif(rp.full_name, ''), nullif(rp.display_name, ''), rp.username)
  from public.deletion_log l
  left join public.profiles p on p.id = l.deleted_by
  left join public.profiles rp on rp.id = l.restored_by
  where qnlbc_private.caller_is_admin()
  order by l.deleted_at desc
  limit least(greatest(coalesce(max_rows, 200), 1), 500);
$$;
revoke all on function public.list_deletion_log(integer) from public, anon;
grant execute on function public.list_deletion_log(integer) to authenticated;

create or replace function public.restore_deleted_item(log_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  entry public.deletion_log;
  affected integer;
begin
  if not qnlbc_private.caller_is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  select * into entry from public.deletion_log where id = log_id for update;
  if not found then raise exception 'This deleted item was not found.'; end if;
  if entry.restored_at is not null then raise exception 'This item was already restored.'; end if;
  if entry.table_name in ('church_activities', 'sermon_outlines') then
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict (id) do nothing',
      entry.table_name, entry.table_name) using entry.snapshot;
    get diagnostics affected = row_count;
    update public.deletion_log set restored_at = now(), restored_by = auth.uid() where id = log_id;
  elsif entry.table_name = any(array['songs','setlists','special_numbers','choir_entries','practice_entries','birthdays','anniversaries','visitors','recognitions']) then
    perform set_config('qnlbc.allow_deletion_change', 'on', true);
    execute format('update public.%I set deleted_at = null where id = $1 and deleted_at is not null', entry.table_name)
      using entry.record_id;
    get diagnostics affected = row_count;
    -- The soft-delete trigger marks the log row restored; mark it here too in case it was already active.
    update public.deletion_log set restored_at = coalesce(restored_at, now()), restored_by = coalesce(restored_by, auth.uid()) where id = log_id;
  else
    raise exception 'This item cannot be restored.';
  end if;
  if affected = 0 then raise exception 'This item is already back or no longer exists.'; end if;
end;
$$;
revoke all on function public.restore_deleted_item(bigint) from public, anon;
grant execute on function public.restore_deleted_item(bigint) to authenticated;

create or replace function public.admin_set_member_avatar(target_user uuid, new_avatar text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not qnlbc_private.caller_is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  if new_avatar is not null and (length(new_avatar) > 100000 or new_avatar !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then
    raise exception 'Choose a compressed JPEG profile picture.';
  end if;
  update public.profiles set avatar_url = new_avatar where id = target_user;
  if not found then raise exception 'Account unavailable.'; end if;
end;
$$;
revoke all on function public.admin_set_member_avatar(uuid, text) from public, anon;
grant execute on function public.admin_set_member_avatar(uuid, text) to authenticated;

commit;
