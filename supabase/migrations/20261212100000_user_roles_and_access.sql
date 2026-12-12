-- User accounts: full name, ministry roles (labels only) and per-person access switches.
-- Marius (Dec 12 2026): the admin is the highest and chooses everything in Settings.
-- Roles never grant access by themselves; every access switch can be turned on for anyone.
-- Everyone keeps the access they have today; the admin adjusts it afterwards.
begin;

-- 1. Full name next to the display name ("BRO MARIUS").
alter table public.profiles add column if not exists full_name text
  check (full_name is null or char_length(full_name) <= 160);

-- 2. Access switches. Add / Edit / Delete stay in can_add, can_edit, can_delete.
alter table public.profiles add column if not exists access text[] not null default '{}';
alter table public.profiles add constraint profiles_access_known check (access <@ array[
  'tab_schedules', 'tab_celebrants', 'tab_songs', 'tab_setlists',
  'ministry_helps', 'post_outlines',
  'todo_setlist', 'todo_song_numbers', 'todo_choir', 'todo_outline',
  'lyrics_alerts'
]::text[]);

-- Today's access, unchanged: every tab for everyone; posting outlines for whoever can add today;
-- Ministry Helps and the outline to-do for Pastor Ariel; lyrics alerts for the AVP accounts.
update public.profiles set access = array['tab_schedules', 'tab_celebrants', 'tab_songs', 'tab_setlists']
  || case when can_add then array['post_outlines'] else '{}' end
  || case when lower(username) = 'qnlbcpastor' then array['ministry_helps', 'todo_outline'] else '{}' end
  || case when exists (select 1 from qnlbc_private.avp_lyrics_recipients a where a.user_id = profiles.id) then array['lyrics_alerts'] else '{}' end;

-- New accounts see every tab until the admin changes it.
alter table public.profiles alter column access set default array['tab_schedules', 'tab_celebrants', 'tab_songs', 'tab_setlists'];

create or replace function public.has_access(feature text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active
      and (p.role = 'admin' or feature = any (p.access))
  );
$$;
revoke all on function public.has_access(text) from public, anon;
grant execute on function public.has_access(text) to authenticated;

-- 3. Posting sermon outlines needs its own switch (plus Add, as before).
drop policy if exists sermon_insert on public.sermon_outlines;
create policy sermon_insert on public.sermon_outlines for insert to authenticated with check (
  author_id = (select auth.uid()) and public.has_permission('add') and public.has_access('post_outlines')
);

-- 4. Missing lyrics alerts follow the switch (the alert job reads avp_lyrics_recipients).
create or replace function qnlbc_private.sync_lyrics_alert_recipient()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if 'lyrics_alerts' = any (new.access) then
    insert into qnlbc_private.avp_lyrics_recipients(user_id) values (new.id) on conflict do nothing;
  else
    delete from qnlbc_private.avp_lyrics_recipients where user_id = new.id;
  end if;
  return new;
end; $$;
revoke all on function qnlbc_private.sync_lyrics_alert_recipient() from public, anon, authenticated;
create trigger sync_lyrics_alert_recipient after insert or update of access on public.profiles
  for each row execute function qnlbc_private.sync_lyrics_alert_recipient();

-- 5. Ministry roles: a list the admin keeps (labels for display and filtering only).
create table public.ministry_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index ministry_roles_name_key on public.ministry_roles (lower(btrim(name)));
alter table public.ministry_roles enable row level security;
create policy ministry_roles_read on public.ministry_roles for select to authenticated using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active));
create policy ministry_roles_admin_insert on public.ministry_roles for insert to authenticated with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin'));
create policy ministry_roles_admin_update on public.ministry_roles for update to authenticated using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin')) with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin'));
create policy ministry_roles_admin_delete on public.ministry_roles for delete to authenticated using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin'));
revoke all on public.ministry_roles from anon;
grant select, insert, update, delete on public.ministry_roles to authenticated;

insert into public.ministry_roles(name, sort_order) values
  ('Pastor', 1), ('Preacher', 2), ('Worship team', 3), ('Presider', 4), ('AVP', 5), ('Member', 6);

create table public.profile_ministry_roles (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.ministry_roles(id) on delete cascade,
  primary key (profile_id, role_id)
);
create index profile_ministry_roles_role_idx on public.profile_ministry_roles(role_id);
alter table public.profile_ministry_roles enable row level security;
create policy profile_ministry_roles_read on public.profile_ministry_roles for select to authenticated
  using (profile_id = (select auth.uid()) or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active));
revoke all on public.profile_ministry_roles from anon;
grant select on public.profile_ministry_roles to authenticated;

-- Only the obvious ones; the admin sets the rest.
insert into public.profile_ministry_roles(profile_id, role_id)
select p.id, r.id from public.profiles p join public.ministry_roles r on r.name = 'Pastor' where lower(p.username) = 'qnlbcpastor';
insert into public.profile_ministry_roles(profile_id, role_id)
select a.user_id, r.id from qnlbc_private.avp_lyrics_recipients a join public.ministry_roles r on r.name = 'AVP';

-- Replace a person's roles in one step (admin only).
create or replace function public.set_profile_ministry_roles(target uuid, role_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active and p.role = 'admin') then raise exception 'Only an admin can change roles' using errcode = '42501'; end if;
  delete from public.profile_ministry_roles where profile_id = target and role_id <> all (coalesce(role_ids, '{}'));
  insert into public.profile_ministry_roles(profile_id, role_id)
  select target, r.id from public.ministry_roles r where r.id = any (coalesce(role_ids, '{}'))
  on conflict do nothing;
end; $$;
revoke all on function public.set_profile_ministry_roles(uuid, uuid[]) from public, anon;
grant execute on function public.set_profile_ministry_roles(uuid, uuid[]) to authenticated;

commit;
