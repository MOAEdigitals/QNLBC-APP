-- Synthetic baseline for migration tests. Never apply this file to a hosted project.
\ir assignment_schema_fixture.sql

alter table public.profiles add column avatar_url text;
grant select on public.profiles to service_role;

alter table public.setlists
  add column welcome_song text, add column closing_song text, add column theme_song text,
  add column sunday_school_notes text, add column worship_notes text,
  add column program_notes text, add column general_notes text;

create table public.songs (
  id uuid primary key default gen_random_uuid(), title text not null, lyrics text,
  revision bigint not null default 1, updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.setlist_items (
  id uuid primary key default gen_random_uuid(), setlist_id uuid not null references public.setlists,
  section text not null, position integer not null check (position >= 0), song_id uuid references public.songs,
  song_title text not null, key_note text, notes text, lyrics_mode text not null,
  lyrics_snapshot text, source_song_revision bigint, revision bigint not null default 1,
  deleted_at timestamptz, unique(setlist_id, section, position)
);
create table public.special_numbers (
  id uuid primary key default gen_random_uuid(), scheduled_date date not null, performer_name text not null,
  song_id uuid references public.songs, song_title text, lyrics_mode text not null default 'live',
  lyrics_snapshot text, status text, is_done boolean not null default false,
  revision bigint not null default 1, deleted_at timestamptz
);
create table public.choir_entries (
  id uuid primary key default gen_random_uuid(), service_date date, revision bigint not null default 1, deleted_at timestamptz
);
create table public.practice_entries (
  id uuid primary key default gen_random_uuid(), group_name text not null check (length(btrim(group_name)) > 0),
  target_date date, practice_date date, practice_time time, assigned_event text,
  song_id uuid references public.songs, song_title text not null, lyrics_mode text not null,
  lyrics_snapshot text, source_song_revision bigint, notes text,
  is_done boolean not null default false, revision bigint not null default 1, deleted_at timestamptz
);
create table public.vocal_parts (
  id uuid primary key default gen_random_uuid(), practice_id uuid not null references public.practice_entries,
  label text not null check (label in ('Soprano', 'Tenor', 'Custom')), custom_label text, name text, notes text,
  position integer not null, revision bigint not null default 1, deleted_at timestamptz,
  created_by uuid default auth.uid(), unique(practice_id, position)
);
create table public.vocal_part_assignments (
  id uuid primary key default gen_random_uuid(), revision bigint not null default 1, deleted_at timestamptz
);
create table public.media (
  id uuid primary key default gen_random_uuid(), revision bigint not null default 1, deleted_at timestamptz
);
create table public.attachments (
  id uuid primary key default gen_random_uuid(), owner_type text not null, owner_id uuid not null,
  name text not null, category text, kind text not null, external_url text not null,
  media_id uuid references public.media, text_content text, position integer not null,
  revision bigint not null default 1, created_by uuid not null default auth.uid(), deleted_at timestamptz
);
create table public.birthdays (
  id uuid primary key default gen_random_uuid(), name text not null, birth_date date not null,
  revision bigint not null default 1, deleted_at timestamptz
);
create table public.anniversaries (
  id uuid primary key default gen_random_uuid(), title text not null, type text not null,
  anniversary_date date not null, revision bigint not null default 1, deleted_at timestamptz
);
create table public.recognitions (
  id uuid primary key default gen_random_uuid(), name text not null, recognition_type text not null,
  custom_type text, recognition_date date not null, revision bigint not null default 1, deleted_at timestamptz
);
create table public.visitors (
  id uuid primary key default gen_random_uuid(), revision bigint not null default 1, deleted_at timestamptz
);

do $$
declare relation text;
begin
  foreach relation in array array['songs','setlists','setlist_items','special_numbers','choir_entries',
    'practice_entries','vocal_parts','vocal_part_assignments','media','attachments',
    'birthdays','anniversaries','visitors','recognitions'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('grant select, insert, update on public.%I to authenticated', relation);
    execute format('create policy active_member_read on public.%I for select to authenticated
      using (exists (select 1 from public.profiles where id = auth.uid() and active))', relation);
    if relation <> 'setlists' then
      execute format('create trigger bump_revision before update on public.%I
        for each row execute function public.bump_setlist_revision()', relation);
    end if;
  end loop;
end;
$$;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets, name text not null
);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select parts[1:cardinality(parts)-1] from (select string_to_array(name, '/') as parts) p
$$;
create function storage.extension(name text) returns text language sql immutable as $$
  select substring(name from '\.([^./]+)$')
$$;

create publication supabase_realtime;
