-- Synthetic data for the existing SQL assertions and the restore drill.
insert into auth.users(id, raw_user_meta_data) values
  ('cd270000-0000-0000-0000-000000000001', '{"username":"notes.test.admin","display_name":"Synthetic Admin"}'),
  ('cd270000-0000-0000-0000-000000000002', '{"username":"notes.test.member","display_name":"Synthetic Member"}'),
  ('cd270000-0000-0000-0000-000000000003', '{"username":"disabled.test","display_name":"Synthetic Inactive"}');
update public.profiles set role = 'admin' where username = 'notes.test.admin';
update public.profiles set active = false where username = 'disabled.test';
insert into public.songs(id, title, lyrics) values
  ('cd270000-0000-0000-0000-000000000010', 'Restore drill hymn', E'Verse\n\nChorus');
insert into public.anniversaries(title, type, anniversary_date) values ('Synthetic event', 'Church', '2031-06-01');
insert into public.recognitions(name, recognition_type, recognition_date) values ('Synthetic person', 'Custom', '2031-06-02');
