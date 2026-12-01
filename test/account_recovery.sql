begin;

create function pg_temp.check_result(ok boolean, message text) returns void
language plpgsql as $$ begin if ok is distinct from true then raise exception '%', message; end if; end; $$;

insert into auth.users(id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', '{"username":"admin_test"}'),
  ('00000000-0000-0000-0000-000000000002', '{"username":"member_test"}');
update public.profiles set role = 'admin' where username = 'admin_test';
grant select on public.profiles to service_role;

set local role service_role;
do $$ begin
  begin
    perform public.issue_account_access_code('00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000002', repeat('a', 64));
    raise exception 'Non-admin account issued a code';
  exception when insufficient_privilege then null;
  end;
end; $$;

select pg_temp.check_result(
  public.issue_account_access_code('00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002', repeat('a', 64)) = now() + interval '15 minutes',
  'New codes expire after 15 minutes');
select public.issue_account_access_code('00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002', repeat('b', 64));
select pg_temp.check_result(not public.claim_account_access_code(
  '00000000-0000-0000-0000-000000000002', repeat('a', 64)), 'Reissue invalidates the previous code');
select pg_temp.check_result(not public.claim_account_access_code(
  '00000000-0000-0000-0000-000000000001', repeat('b', 64)), 'Codes belong to one account');
select pg_temp.check_result(public.claim_account_access_code(
  '00000000-0000-0000-0000-000000000002', repeat('b', 64)), 'Correct code can be claimed');
select pg_temp.check_result(not public.claim_account_access_code(
  '00000000-0000-0000-0000-000000000002', repeat('b', 64)), 'Claimed code cannot be reused');
update qnlbc_private.account_access_codes set claimed_at = null, expires_at = now();
select pg_temp.check_result(not public.claim_account_access_code(
  '00000000-0000-0000-0000-000000000002', repeat('b', 64)), 'Expired code cannot be claimed');
reset role;

select pg_temp.check_result(
  not has_function_privilege('authenticated', 'public.issue_account_access_code(uuid,uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.claim_account_access_code(uuid,text)', 'execute')
  and not has_table_privilege('authenticated', 'qnlbc_private.account_access_codes', 'select')
  and not has_function_privilege('anon', 'public.register_push_device_with_logout(uuid,text,text)', 'execute'),
  'Client roles cannot issue, claim or read code hashes, and anonymous callers cannot register');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select public.register_push_device_with_logout('00000000-0000-0000-0000-000000000003',
  'test-token-one-0123456789', encode(sha256(convert_to(repeat('a', 64), 'UTF8')), 'hex'));
select public.register_push_device_with_logout('00000000-0000-0000-0000-000000000003',
  'test-token-two-0123456789', encode(sha256(convert_to(repeat('b', 64), 'UTF8')), 'hex'));
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select public.revoke_push_device_after_logout('00000000-0000-0000-0000-000000000003', repeat('a', 64));
reset role;
select pg_temp.check_result((select count(*) = 1 from public.push_devices), 'Old proof cannot revoke the new registration');
set local role anon;
select public.revoke_push_device_after_logout('00000000-0000-0000-0000-000000000003', repeat('b', 64));
select public.revoke_push_device_after_logout('00000000-0000-0000-0000-000000000003', repeat('b', 64));
reset role;
select pg_temp.check_result((select count(*) = 0 from public.push_devices), 'Correct proof revokes once, including after sign-out');

rollback;
