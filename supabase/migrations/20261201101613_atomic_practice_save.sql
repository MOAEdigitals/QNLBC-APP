begin;

create table qnlbc_private.practice_save_receipts (
  caller_id uuid not null,
  practice_id uuid not null references public.practice_entries(id) on delete cascade,
  starting_revision bigint not null,
  payload_hash bytea not null,
  primary key (caller_id, practice_id, starting_revision)
);
alter table qnlbc_private.practice_save_receipts enable row level security;
revoke all on qnlbc_private.practice_save_receipts from public, anon, authenticated;
grant select, insert on qnlbc_private.practice_save_receipts to authenticated;
create policy practice_receipt_read on qnlbc_private.practice_save_receipts
  for select to authenticated using (caller_id = (select auth.uid()));
create policy practice_receipt_insert on qnlbc_private.practice_save_receipts
  for insert to authenticated with check (caller_id = (select auth.uid()));

-- Each change to a track or a vocal part invalidates an older aggregate draft.
-- The narrow trigger also covers existing apps and upload-only member workflows.
create function qnlbc_private.bump_practice_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_owner uuid;
  new_owner uuid;
  old_kind text;
  new_kind text;
  parent_ids uuid[];
begin
  if tg_table_name = 'vocal_parts' then
    if tg_op <> 'INSERT' then old_owner := old.practice_id; end if;
    if tg_op <> 'DELETE' then new_owner := new.practice_id; end if;
    parent_ids := array[old_owner, new_owner];
  else
    if tg_op <> 'INSERT' then old_owner := old.owner_id; old_kind := old.owner_type; end if;
    if tg_op <> 'DELETE' then new_owner := new.owner_id; new_kind := new.owner_type; end if;
    select array_agg(distinct coalesce(v.practice_id, case when r.kind = 'practice' then r.owner end))
      into parent_ids
      from (values (old_kind, old_owner), (new_kind, new_owner)) as r(kind, owner)
      left join public.vocal_parts v on r.kind = 'vocal_part' and v.id = r.owner
      where r.kind in ('practice', 'vocal_part');
  end if;
  update public.practice_entries
    set revision = revision + 1
    where id = any(parent_ids) and deleted_at is null;
  return null;
end;
$$;
revoke all on function qnlbc_private.bump_practice_revision() from public, anon, authenticated;
create trigger practice_revision_on_part_change after insert or update or delete on public.vocal_parts
  for each row execute function qnlbc_private.bump_practice_revision();
create trigger practice_revision_on_attachment_change after insert or update or delete on public.attachments
  for each row execute function qnlbc_private.bump_practice_revision();

create function qnlbc_private.replace_practice_attachments(p_kind text, p_owner uuid, p_items jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  incoming public.attachments;
  saved public.attachments;
  kept uuid[] := '{}';
  next_position integer := 0;
begin
  if p_kind not in ('practice', 'vocal_part') or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Invalid practice attachments';
  end if;
  for item in select value from jsonb_array_elements(p_items) loop
    incoming := jsonb_populate_record(null::public.attachments, item || jsonb_build_object('owner_type', p_kind));
    if incoming.id = any(kept) then raise exception 'Duplicate attachment'; end if;
    if coalesce(btrim(incoming.external_url), '') = '' then raise exception 'Audio URL required'; end if;

    -- Legacy imports can have attachments without UUIDs. Match their position
    -- only within the same owner, and leave another owner's IDs untouched.
    select * into saved from public.attachments a
      where a.owner_type = incoming.owner_type and a.owner_id = p_owner
        and a.deleted_at is null and not (a.id = any(kept))
        and (a.id = incoming.id or (incoming.id is null and a.position = next_position))
      order by a.id limit 1;
    if found then
      update public.attachments set name = incoming.name, category = incoming.category,
        kind = incoming.kind, external_url = incoming.external_url, media_id = null,
        text_content = null, position = next_position
        where id = saved.id returning * into saved;
    else
      insert into public.attachments(id, owner_type, owner_id, name, category, kind, external_url, position)
        values(coalesce(incoming.id, gen_random_uuid()), incoming.owner_type, p_owner, incoming.name,
          incoming.category, incoming.kind, incoming.external_url, next_position)
        returning * into saved;
    end if;
    if saved.id is null then raise exception 'Could not save the practice attachment'; end if;
    kept := array_append(kept, saved.id);
    next_position := next_position + 1;
  end loop;
  for saved in select a.* from public.attachments a
    where a.owner_type::text = p_kind and a.owner_id = p_owner and a.deleted_at is null
      and not (a.id = any(kept))
  loop
    perform public.soft_delete_record('attachments', saved.id, saved.revision);
  end loop;
end;
$$;
revoke all on function qnlbc_private.replace_practice_attachments(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function qnlbc_private.replace_practice_attachments(text,uuid,jsonb) to authenticated;

create function public.save_practice_atomic(
  p_target_id uuid, p_expected_revision bigint, p_parent jsonb, p_parts jsonb, p_attachments jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  creating boolean := p_expected_revision = 0;
  payload_hash bytea;
  prior_hash bytea;
  incoming public.practice_entries;
  parent public.practice_entries;
  item jsonb;
  incoming_part public.vocal_parts;
  saved_part public.vocal_parts;
  kept_parts uuid[] := '{}';
  next_position integer;
begin
  if p_target_id is null or p_expected_revision is null or p_expected_revision < 0
    or jsonb_typeof(p_parent) is distinct from 'object'
    or (p_parts is not null and jsonb_typeof(p_parts) <> 'array')
    or (p_attachments is not null and jsonb_typeof(p_attachments) <> 'array') then
    raise exception 'Invalid practice submission';
  end if;
  if actor is null or not public.has_permission(case when creating then 'add' else 'edit' end) then
    raise exception 'Practice permission required' using errcode = '42501';
  end if;
  payload_hash := sha256(convert_to(jsonb_build_array(p_parent, p_parts, p_attachments)::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(p_target_id::text, 0));
  select r.payload_hash into prior_hash from qnlbc_private.practice_save_receipts r
    where r.caller_id = actor and r.practice_id = p_target_id and r.starting_revision = p_expected_revision;

  if prior_hash is not null then
    if prior_hash <> payload_hash then
      raise exception 'Practice changed. Reopen it before saving again.' using errcode = 'PT409';
    end if;
  else
    incoming := jsonb_populate_record(null::public.practice_entries, p_parent);
    if creating then
      insert into public.practice_entries(id, group_name, target_date, practice_date, practice_time, assigned_event,
        song_id, song_title, lyrics_mode, lyrics_snapshot, source_song_revision, notes, is_done)
      values(p_target_id, incoming.group_name, incoming.target_date, incoming.practice_date, incoming.practice_time,
        incoming.assigned_event, incoming.song_id, incoming.song_title, incoming.lyrics_mode, incoming.lyrics_snapshot,
        incoming.source_song_revision, incoming.notes, incoming.is_done)
      returning * into parent;
    else
      update public.practice_entries set group_name = incoming.group_name, target_date = incoming.target_date,
        practice_date = incoming.practice_date, practice_time = incoming.practice_time, assigned_event = incoming.assigned_event,
        song_id = incoming.song_id, song_title = incoming.song_title, lyrics_mode = incoming.lyrics_mode,
        lyrics_snapshot = incoming.lyrics_snapshot, source_song_revision = incoming.source_song_revision,
        notes = incoming.notes, is_done = incoming.is_done, revision = revision + 1
        where id = p_target_id and deleted_at is null and revision = p_expected_revision returning * into parent;
      if not found then raise exception 'Practice changed or is unavailable. Reopen it before saving.' using errcode = 'PT409'; end if;
    end if;

    if p_parts is not null then
      for item in select value from jsonb_array_elements(p_parts) loop
        incoming_part := jsonb_populate_record(null::public.vocal_parts, item);
        if incoming_part.id = any(kept_parts) then raise exception 'Duplicate vocal part'; end if;
        select * into saved_part from public.vocal_parts
          where id = incoming_part.id and practice_id = parent.id and deleted_at is null;
        if found then
          update public.vocal_parts set label = incoming_part.label, custom_label = incoming_part.custom_label,
            name = incoming_part.name, notes = incoming_part.notes
            where id = saved_part.id returning * into saved_part;
        else
          select coalesce(max(position), -1) + 1 into next_position
            from public.vocal_parts where practice_id = parent.id;
          insert into public.vocal_parts(id, practice_id, label, custom_label, name, notes, position)
            values(coalesce(incoming_part.id, gen_random_uuid()), parent.id, incoming_part.label,
              incoming_part.custom_label, incoming_part.name, incoming_part.notes, next_position)
            returning * into saved_part;
        end if;
        if saved_part.id is null then raise exception 'Could not save the vocal part'; end if;
        perform qnlbc_private.replace_practice_attachments('vocal_part', saved_part.id, item->'audio');
        kept_parts := array_append(kept_parts, saved_part.id);
      end loop;
      for saved_part in select * from public.vocal_parts
        where practice_id = parent.id and deleted_at is null and not (id = any(kept_parts))
      loop
        perform public.soft_delete_record('vocal_parts', saved_part.id, saved_part.revision);
      end loop;
    end if;
    if p_attachments is not null then
      perform qnlbc_private.replace_practice_attachments('practice', parent.id, p_attachments);
    end if;

    insert into qnlbc_private.practice_save_receipts(caller_id, practice_id, starting_revision, payload_hash)
      values(actor, p_target_id, p_expected_revision, payload_hash);
  end if;

  select * into parent from public.practice_entries where id = p_target_id and deleted_at is null;
  if not found then raise exception 'Practice is unavailable.' using errcode = 'PT409'; end if;
  return jsonb_build_object(
    'parent', to_jsonb(parent),
    'parts', coalesce((select jsonb_agg(to_jsonb(v) order by v.position, v.id) from public.vocal_parts v
      where v.practice_id = parent.id and v.deleted_at is null), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(to_jsonb(a) order by a.position, a.id) from public.attachments a
      where a.deleted_at is null and ((a.owner_type = 'practice' and a.owner_id = parent.id)
        or (a.owner_type = 'vocal_part' and exists (select 1 from public.vocal_parts v
          where v.id = a.owner_id and v.practice_id = parent.id and v.deleted_at is null)))), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.save_practice_atomic(uuid,bigint,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.save_practice_atomic(uuid,bigint,jsonb,jsonb,jsonb) to authenticated;
commit;
