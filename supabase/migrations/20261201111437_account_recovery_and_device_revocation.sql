begin;

create table qnlbc_private.account_access_codes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  claimed_at timestamptz
);
alter table qnlbc_private.account_access_codes enable row level security;
revoke all on qnlbc_private.account_access_codes from public, anon, authenticated;
grant select, insert, update on qnlbc_private.account_access_codes to service_role;

create function public.issue_account_access_code(p_caller uuid, p_target uuid, p_code_hash text)
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare
  expiry timestamptz := now() + interval '15 minutes';
begin
  if not exists (select 1 from public.profiles where id = p_caller and active and role = 'admin')
    or not exists (select 1 from public.profiles where id = p_target and active) then
    raise exception 'Active administrator and member accounts required' using errcode = '42501';
  end if;

  insert into qnlbc_private.account_access_codes as codes(user_id, code_hash, expires_at)
    values(p_target, p_code_hash, expiry)
    on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, claimed_at = null
    where codes.claimed_at is null or codes.claimed_at <= now() - interval '2 minutes';
  if not found then raise exception 'A password reset is in progress. Try again in two minutes.'; end if;
  return expiry;
end;
$$;

create function public.claim_account_access_code(p_target uuid, p_code_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update qnlbc_private.account_access_codes c set claimed_at = now()
    where c.user_id = p_target and c.code_hash = p_code_hash and c.claimed_at is null and c.expires_at > now()
      and exists (select 1 from public.profiles p where p.id = c.user_id and p.active);
  return found;
end;
$$;

revoke all on function public.issue_account_access_code(uuid,uuid,text), public.claim_account_access_code(uuid,text)
  from public, anon, authenticated;
grant execute on function public.issue_account_access_code(uuid,uuid,text), public.claim_account_access_code(uuid,text)
  to service_role;

alter table public.push_devices add column logout_proof_hash text check (logout_proof_hash ~ '^[a-f0-9]{64}$');

create or replace function public.register_push_device(device_id uuid, registration_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not qnlbc_private.is_active_account() then raise exception 'Active account required' using errcode = '42501'; end if;
  if device_id is null or registration_token is null or length(registration_token) not between 20 and 4096 then
    raise exception 'Invalid device registration';
  end if;
  delete from qnlbc_private.push_deliveries where push_deliveries.device_id in
    (select id from public.push_devices d where d.device_id = register_push_device.device_id and d.user_id <> auth.uid());
  delete from public.push_devices where token = registration_token and push_devices.device_id <> register_push_device.device_id;
  insert into public.push_devices(device_id, user_id, token) values(device_id, auth.uid(), registration_token)
  on conflict on constraint push_devices_device_id_key do update
    set user_id = auth.uid(), token = excluded.token, updated_at = now(), logout_proof_hash = null;
end;
$$;

create function public.register_push_device_with_logout(p_device_id uuid, p_registration_token text, p_logout_hash text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_logout_hash is null or p_logout_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid device proof'; end if;
  perform public.register_push_device(p_device_id, p_registration_token);
  update public.push_devices set logout_proof_hash = p_logout_hash
    where device_id = p_device_id and user_id = auth.uid();
end;
$$;

-- Anonymous callers must prove possession of this installation's independent
-- random secret. The function cannot read devices or revoke anyone else's token.
create function public.revoke_push_device_after_logout(p_device_id uuid, p_logout_proof text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_devices
    where device_id = p_device_id and p_logout_proof ~ '^[a-f0-9]{64}$'
      and logout_proof_hash = encode(sha256(convert_to(p_logout_proof, 'UTF8')), 'hex');
$$;
revoke all on function public.register_push_device_with_logout(uuid,text,text) from public, anon, authenticated;
grant execute on function public.register_push_device_with_logout(uuid,text,text) to authenticated;
revoke all on function public.revoke_push_device_after_logout(uuid,text) from public, anon, authenticated;
grant execute on function public.revoke_push_device_after_logout(uuid,text) to anon, authenticated;

commit;
