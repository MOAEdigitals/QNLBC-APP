-- Run against the clean destination after restoring the synthetic dump.
begin;
do $$ begin
  assert exists(
    select 1 from public.setlist_items i join public.setlists l on l.id = i.setlist_id
    join public.songs s on s.id = i.song_id
    where i.id = 'cd270000-0000-0000-0000-000000000041'
      and l.title = 'Restore drill setlist' and s.title = 'Restore drill hymn'
      and i.lyrics_snapshot = E'Verse\n\nChorus' and i.position = 0
  ), 'Restore lost setlist relationships or lyrics';
  assert exists(
    select 1 from auth.users u join public.profiles p using (id)
    where p.username = 'notes.test.member' and p.active
  ), 'Restore lost the Auth-to-profile relationship';
end; $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000002', true);
do $$ begin
  assert exists(select 1 from public.personal_notes where id = 'cd270000-0000-0000-0000-000000000042'
    and body = E'Synthetic note\nTwo lines'), 'Restore lost the note or its owner access';
  assert not exists(select 1 from storage.objects where name like '%/fixture.pdf'),
    'Restore exposed a draft attachment to another member';
end; $$;
select set_config('request.jwt.claim.sub', 'cd270000-0000-0000-0000-000000000001', true);
do $$ begin
  assert not exists(select 1 from public.personal_notes where id = 'cd270000-0000-0000-0000-000000000042'),
    'Restore exposed a private note to another account';
  assert exists(select 1 from storage.objects where name like '%/fixture.pdf'),
    'Restore lost the outline attachment metadata or its access policy';
end; $$;
reset role;
rollback;
