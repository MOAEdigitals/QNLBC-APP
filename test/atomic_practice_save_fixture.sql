do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end;
$$;
create schema auth;
create schema qnlbc_private;
grant usage on schema auth, qnlbc_private to authenticated;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create function public.has_permission(permission_name text) returns boolean language sql stable as $$
  select auth.uid() is not null and permission_name = any(string_to_array(
    current_setting('qnlbc.test_permissions', true), ','
  ));
$$;

create type public.test_lyrics_mode as enum ('live', 'snapshot');
create type public.test_owner as enum ('practice', 'vocal_part', 'song');
create type public.test_kind as enum ('audio', 'video');
create table public.practice_entries (
  id uuid primary key default gen_random_uuid(), group_name text not null,
  target_date date, practice_date date, practice_time time, assigned_event text,
  song_id uuid, song_title text not null, lyrics_mode public.test_lyrics_mode not null,
  lyrics_snapshot text, source_song_revision bigint, notes text,
  is_done boolean not null, revision bigint not null default 1, deleted_at timestamptz
);
create table public.vocal_parts (
  id uuid primary key default gen_random_uuid(), practice_id uuid not null references public.practice_entries,
  label text not null check (label in ('Soprano', 'Tenor', 'Custom')), custom_label text, name text, notes text,
  position integer not null, revision bigint not null default 1, deleted_at timestamptz,
  unique(practice_id, position)
);
create table public.attachments (
  id uuid primary key default gen_random_uuid(), owner_type public.test_owner not null, owner_id uuid not null,
  name text not null, category text, kind public.test_kind not null, external_url text not null,
  media_id uuid, text_content text, position integer not null, revision bigint not null default 1,
  created_by uuid not null default auth.uid(), deleted_at timestamptz
);

do $$
declare relation text;
begin
  foreach relation in array array['practice_entries', 'vocal_parts', 'attachments'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('grant select, insert, update on public.%I to authenticated', relation);
    execute format('create policy allowed_reads on public.%I for select to authenticated using (auth.uid() is not null)', relation);
    execute format('create policy allowed_inserts on public.%I for insert to authenticated with check (public.has_permission(''add''))', relation);
    execute format('create policy allowed_updates on public.%I for update to authenticated using (public.has_permission(''edit''))', relation);
  end loop;
end;
$$;

create policy allowed_owner_upload on public.attachments for update to authenticated using (
  public.has_permission('upload') and created_by = auth.uid()
);

create function public.soft_delete_record(target_table text, target_id uuid, expected_revision bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare next_revision bigint;
begin
  if not public.has_permission('delete') or target_table not in ('vocal_parts', 'attachments') then
    raise insufficient_privilege;
  end if;
  execute format('update public.%I set deleted_at = now(), revision = revision + 1 where id = $1 and revision = $2 and deleted_at is null returning revision', target_table)
    into next_revision using target_id, expected_revision;
  if next_revision is null then raise exception 'Revision conflict'; end if;
  return next_revision;
end;
$$;
