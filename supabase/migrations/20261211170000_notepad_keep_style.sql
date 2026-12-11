-- Notepad works like sticky notes (Google Keep style): colours, pinned notes,
-- checklists and notes without a title. Additive only; existing notes keep
-- their text and get the default colour, unpinned, as plain notes.
begin;

alter table public.personal_notes
  add column color text not null default 'default'
    check (color in ('default','red','orange','yellow','green','teal','blue','darkblue','purple','pink','brown','gray')),
  add column pinned boolean not null default false,
  add column checklist boolean not null default false;

-- A note may now be untitled (Keep shows the text alone). It still needs a
-- title or some text, and the title stays at most 200 characters.
alter table public.personal_notes drop constraint if exists personal_notes_title_check;
alter table public.personal_notes
  add constraint personal_notes_title_check check (length(title) <= 200),
  add constraint personal_notes_not_empty check (length(btrim(title)) > 0 or length(btrim(body)) > 0);

commit;
