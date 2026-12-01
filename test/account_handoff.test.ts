import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync('src/services/accountAccess.ts', 'utf8');

function harness(status: number, profile: () => Promise<unknown> = async () => ({ id: 'member', active: true })) {
  const calls: { name: string; body?: any }[] = [];
  const exports: Record<string, any> = {};
  const supabase = {
    functions: { invoke: async (name: string, options: any) => {
      calls.push({ name, body: options.body });
      assert.equal(options.timeout, 20_000);
      return status === 200
        ? { data: { access_token: 'access', refresh_token: 'refresh' } }
        : { error: { context: Response.json({ error: 'The setup or reset code is invalid or expired.' }, { status }) } };
    } },
    auth: { setSession: async () => {
      calls.push({ name: 'setSession' });
      return { data: { user: { id: 'member' } } };
    } },
  };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, Error,
    require: (name: string) => name === './supabaseData' ? { fetchCurrentUserProfile: profile } : {
      supabase,
      allowDeviceAuthSession: () => calls.push({ name: 'allow' }),
      clearDeviceAuthSession: () => calls.push({ name: 'clear' }),
      revokeDeviceAuthSession: async () => { calls.push({ name: 'revoke' }); },
    },
  });
  return { signIn: exports.signInWithUsername, calls };
}

test('a setup code uses the same endpoint and enables only a verified session', async () => {
  const h = harness(200);
  const code = 'a'.repeat(48);
  assert.equal((await h.signIn('member', 'new-password', code)).id, 'member');
  assert.equal(h.calls[0].body.accessCode, code);
  assert.deepEqual(h.calls.map(call => call.name), ['username-auth', 'allow', 'setSession']);
});

test('throttling and service outages never fall back to direct password sign-in', async () => {
  for (const status of [429, 503]) {
    const h = harness(status);
    await assert.rejects(h.signIn('member', 'existing-password'), status === 429 ? /Too many/ : /temporarily unavailable/);
    assert.deepEqual(h.calls.map(call => call.name), ['username-auth']);
  }
});

test('an inactive or unverifiable profile clears the newly opened device session', async () => {
  const h = harness(200, async () => ({ id: 'member', active: false }));
  await assert.rejects(h.signIn('member', 'old-password'), /account is unavailable/);
  assert.deepEqual(h.calls.map(call => call.name), ['username-auth', 'allow', 'setSession', 'clear', 'revoke']);
});
