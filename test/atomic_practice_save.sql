begin;

set local role anon;
do $$
begin
  begin
    perform public.save_practice_atomic(gen_random_uuid(), 0, '{}'::jsonb, null, null);
    raise exception 'Anonymous Practice RPC was allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config('qnlbc.test_permissions', 'add,edit,delete', true);

do $$
declare
  target_id uuid := '22222222-2222-4222-8222-222222222222';
  other_id uuid := '33333333-3333-4333-8333-333333333333';
  track_id uuid := '44444444-4444-4444-8444-444444444444';
  parent jsonb := '{"group_name":"","song_title":"Practice song","lyrics_mode":"live","is_done":false}';
  parts jsonb := '[{"label":"Custom","custom_label":"Tenor 1","audio":[{"kind":"audio","name":"Tenor guide","external_url":"https://example.test/tenor.mp3"}]}]';
  tracks jsonb := jsonb_build_array(jsonb_build_object('id', track_id, 'kind', 'audio',
    'name', 'Guide', 'external_url', 'https://example.test/guide.mp3'));
  saved jsonb;
  current_revision bigint;
begin
  -- Failure after the parent and vocal rows have been written rolls back all of them.
  begin
    perform public.save_practice_atomic(other_id, 0, parent, parts,
      '[{"name":"Bad kind","kind":"invalid","external_url":"https://example.test/bad"}]');
    raise exception 'Invalid attachment was accepted';
  exception when invalid_text_representation then null;
  end;
  if exists(select 1 from public.practice_entries) or exists(select 1 from public.vocal_parts)
    or exists(select 1 from public.attachments) then
    raise exception 'Rollback left part of the practice saved';
  end if;

  saved := public.save_practice_atomic(target_id, 0, parent, parts, tracks);
  if saved#>>'{parent,id}' is distinct from target_id::text or saved#>>'{parts,0,custom_label}' is distinct from 'Tenor 1'
    or jsonb_array_length(saved->'attachments') is distinct from 2 then
    raise exception 'Create did not return the complete saved practice';
  end if;
  if saved is distinct from public.save_practice_atomic(target_id, 0, parent, parts, tracks) then
    raise exception 'Replayed create rewrote the practice';
  end if;
  current_revision := (saved#>>'{parent,revision}')::bigint;

  -- A standalone track update invalidates a draft opened before that update.
  perform set_config('qnlbc.test_permissions', 'upload', true);
  update public.attachments set external_url = 'https://example.test/new.mp3' where attachments.id = track_id;
  perform set_config('qnlbc.test_permissions', 'add,edit,delete', true);
  begin
    perform public.save_practice_atomic(target_id, current_revision, parent, null, null);
    raise exception 'Stale Practice edit succeeded after track changed';
  exception when sqlstate 'PT409' then null;
  end;
  select revision into current_revision from public.practice_entries p where p.id = target_id;
  parent := parent || '{"song_title":"Updated title"}';
  saved := public.save_practice_atomic(target_id, current_revision, parent, null, null);
  if saved#>>'{parent,song_title}' is distinct from 'Updated title'
    or jsonb_array_length(saved->'attachments') is distinct from 2 then
    raise exception 'Metadata-only update lost related audio';
  end if;
  if saved is distinct from public.save_practice_atomic(target_id, current_revision, parent, null, null) then
    raise exception 'Replayed update rewrote the practice';
  end if;
  begin
    perform public.save_practice_atomic(target_id, current_revision, parent || '{"song_title":"Other editor"}', null, null);
    raise exception 'Conflicting Practice edit succeeded';
  exception when sqlstate 'PT409' then null;
  end;

  perform set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
  perform set_config('qnlbc.test_permissions', 'upload', true);
  if exists(select 1 from qnlbc_private.practice_save_receipts) then
    raise exception 'Another account could read the original receipt';
  end if;
  begin
    perform public.save_practice_atomic(target_id, 0, parent, parts, tracks);
    raise exception 'An upload-only member could save a Practice aggregate';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
