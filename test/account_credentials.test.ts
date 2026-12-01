import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAccountAccess } from '../src/utils/accountCredentials.ts';


test('account delivery includes the username, web link and a current one-time code', () => {
  const code = 'a'.repeat(48);
  const expiry = new Date(Date.now() + 60_000).toISOString();
  const message = formatAccountAccess('test.member', code, expiry);
  assert.match(message, /https:\/\/moaedigitals.github.io\/QNLBC-APP\//);
  assert.ok(message.includes('Username: test.member'));
  assert.ok(message.includes('One-time code: ' + code));
  assert.throws(() => formatAccountAccess('test.member', code, new Date(0).toISOString()), /Issue a new/);
  assert.throws(() => formatAccountAccess('test.member', 'invalid', expiry), /Issue a new/);
});
