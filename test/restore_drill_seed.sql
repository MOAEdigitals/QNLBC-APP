-- Synthetic source data for a restore to an empty database.
begin;
insert into public.setlists(id, type, title, service_date) values
  ('cd270000-0000-0000-0000-000000000040', 'sunday', 'Restore drill setlist', '2000-01-02');
insert into public.setlist_items(id, setlist_id, section, position, song_id, song_title, lyrics_mode, lyrics_snapshot)
values ('cd270000-0000-0000-0000-000000000041', 'cd270000-0000-0000-0000-000000000040',
  'worship', 0, 'cd270000-0000-0000-0000-000000000010', 'Restore drill hymn', 'snapshot', E'Verse\n\nChorus');
insert into public.personal_notes(id, user_id, title, body)
values ('cd270000-0000-0000-0000-000000000042', 'cd270000-0000-0000-0000-000000000002',
  'Restore drill note', E'Synthetic note\nTwo lines');
insert into public.sermon_outlines(id, author_id, service_date, title, preacher, outline, status, attachments)
values ('cd270000-0000-0000-0000-000000000043', 'cd270000-0000-0000-0000-000000000001',
  '2000-01-02', 'Restore drill outline', 'Synthetic speaker', 'Synthetic outline', 'draft',
  '[{"kind":"pdf","path":"cd270000-0000-0000-0000-000000000001/cd270000-0000-0000-0000-000000000043/fixture.pdf","name":"fixture.pdf"}]');
insert into storage.objects(bucket_id, name)
values ('sermon-files', 'cd270000-0000-0000-0000-000000000001/cd270000-0000-0000-0000-000000000043/fixture.pdf');
commit;
