begin;

-- Highlights, bookmarks, notes, tags and collections follow a member across devices.
create table public.bible_marks (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  book text not null check (book ~ '^[1-3]?[A-Z]{2,3}$'),
  chapter integer not null check (chapter between 1 and 150),
  verse integer not null check (verse between 1 and 176),
  bookmark boolean not null default false,
  color text check (color in ('yellow','green','pink','blue')),
  note text not null default '' check (length(note) <= 8000),
  tags text not null default '' check (length(tags) <= 250),
  collections text[] not null default '{}' check (cardinality(collections) <= 100),
  updated_at timestamptz not null default now(),
  primary key(user_id, book, chapter, verse)
);
alter table public.bible_marks enable row level security;
revoke all on public.bible_marks from anon, authenticated;
grant select, insert, update, delete on public.bible_marks to authenticated;
create policy bible_owner_access on public.bible_marks to authenticated
  using (user_id = (select auth.uid()) and (select qnlbc_private.is_active_account()))
  with check (user_id = (select auth.uid()) and (select qnlbc_private.is_active_account()));

-- Tagalog book names now follow the supplied reading plan catalog.
create function pg_temp.tagalog_label(label text) returns text language sql immutable as $$
  select case
    when label ~ '^Esther ' then regexp_replace(label, '^Esther ', 'Ester ')
    when label ~ '^Obadias ' then regexp_replace(label, '^Obadias ', 'Abdias ')
    when label ~ '^Apocalipsis ' then regexp_replace(label, '^Apocalipsis ', 'Pahayag ')
    else regexp_replace(label, '^([12] )?Mga Taga (Roma|Corinto|Galacia|Efeso|Filipos|Colosas|Tesalonica) ', '\1Mga Taga-\2 ')
  end;
$$;
update qnlbc_private.bible_daily_verses set tl_label = pg_temp.tagalog_label(tl_label)
  where tl_label <> pg_temp.tagalog_label(tl_label);
update public.bible_saved_verses set tl_label = pg_temp.tagalog_label(tl_label)
  where tl_label <> pg_temp.tagalog_label(tl_label);

commit;
