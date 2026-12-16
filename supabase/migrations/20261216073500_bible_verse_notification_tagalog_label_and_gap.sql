-- Verse notifications (Marius, Dec 16): label Tagalog verses "(Tagalog)" instead of "(ADB)",
-- and keep a visible blank line between the Tagalog and English verses on the phone
-- (Android drops empty lines in push text, so the spacer line holds U+2800 Braille blank; a no-break space was dropped too).
create or replace function qnlbc_private.bible_verse_body(language text, en_label text, tl_label text, en text, tl text)
 returns text language sql immutable set search_path to ''
as $function$
  select concat_ws(E'\n' || chr(10240) || E'\n',
    case when language in ('tl','both') then tl_label || ' (Tagalog)' || E'\n' || tl end,
    case when language in ('en','both') then en_label || ' (KJV)' || E'\n' || en end);
$function$;

create or replace function qnlbc_private.send_bible_verse(request_id uuid, reference text, language text, verse_body text, message text, recipients uuid[])
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare sent integer;
begin
  perform qnlbc_private.require_admin();
  if request_id is null or reference is null or reference !~ '^[1-3]?[A-Z]{2,3}\.[1-9][0-9]{0,2}\.[1-9][0-9]{0,2}$'
    or language is null or language not in ('tl','en','both')
    or length(btrim(coalesce(verse_body,''))) not between 1 and 5000
    or length(coalesce(message,'')) > 500
    or (recipients is not null and cardinality(recipients) = 0) then
    raise exception 'Invalid Bible verse or recipients';
  end if;
  with created as (
    insert into public.assignment_notifications(user_id,kind,title,body,event_key,bible_reference,bible_language,expires_at)
    select id,'bible_verse','Bible verse',
      replace(replace(concat_ws(E'\n\n',nullif(btrim(message),''),btrim(verse_body)),
        ' (ADB)' || E'\n', ' (Tagalog)' || E'\n'), E'\n\n', E'\n' || chr(10240) || E'\n'),
      'bible-send:'||request_id,reference,language,now()+interval '7 days'
    from public.profiles where active and (recipients is null or id = any(recipients))
    on conflict(user_id,event_key) do nothing returning id,user_id
  ), queued as (
    insert into qnlbc_private.push_deliveries(notification_id,device_id)
    select n.id,d.id from created n join public.push_devices d on d.user_id=n.user_id
    on conflict do nothing returning notification_id
  )
  select count(*) into sent from created;
  return sent;
end;
$function$;
