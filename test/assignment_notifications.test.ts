import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';
import * as accountCodes from '../supabase/functions/_shared/accountCodes.ts';
import { createClient } from '@supabase/supabase-js';
const user1 = '00000000-0000-0000-0000-000000000001';
const user2 = '00000000-0000-0000-0000-000000000002';
const setlistId = '00000000-0000-0000-0000-000000000003';
const flush = () => new Promise(resolve => setImmediate(resolve));

test('inbox cursor reaches records past 100 even when they share a timestamp', async () => {
  const stamp = '2026-12-01T07:00:00.123456+00:00';
  const rows = Array.from({ length: 121 }, (_, index) => ({
    id: `f0000000-0000-4000-8000-${String(121 - index).padStart(12, '0')}`,
    user_id: user1, created_at: stamp, read_at: index === 120 ? null : stamp,
  }));
  const requests: URLSearchParams[] = [];
  const db = createClient('https://fixture.example.test', 'fixture-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      const { searchParams } = new URL(String(input));
      requests.push(searchParams);
      assert.equal(searchParams.get('user_id'), `eq.${user1}`);
      assert.equal(searchParams.get('dismissed_at'), 'is.null');
      assert.equal(searchParams.get('order'), 'created_at.desc,id.desc');
      assert.equal(searchParams.get('limit'), '51');
      const cursor = searchParams.get('or');
      const boundary = cursor && /id\.lt\.([a-f0-9-]+)\)\)$/.exec(cursor)?.[1];
      if (cursor) assert.ok(cursor.includes(`created_at.eq."${stamp}"`) && boundary);
      return Response.json(rows.filter(row => !boundary || row.id < boundary).slice(0, 51));
    } },
  });
  const exports: any = {};
  const source = fs.readFileSync('src/services/assignmentNotifications.ts', 'utf8')
    .replace('import.meta.env.VITE_ANDROID_PUSH_CONFIGURED', "'false'");
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, AbortSignal, require: () => ({ supabase: db }) });
  const first = await exports.fetchAssignmentNotifications(user1);
  const second = await exports.fetchAssignmentNotifications(user1, first.next);
  const third = await exports.fetchAssignmentNotifications(user1, second.next);
  assert.deepEqual([...first.items, ...second.items, ...third.items].map(row => row.id), rows.map(row => row.id));
  assert.equal(third.items.at(-1)?.read_at, null);
  assert.equal(third.next, undefined);
  await assert.rejects(exports.fetchAssignmentNotifications(user1, { created_at: stamp + ',id.neq.any', id: rows[0].id }), /Refresh the inbox/);
  assert.equal(requests.length, 3);
});

async function waitForRegistration(calls: { name: string }[]) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (calls.some(call => call.name === 'register_push_device_with_logout')) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Registration never reached the server');
}
function clientHarness() {
  let currentUser = user1;
  let online = true;
  const listeners = new Map<string, (...args: any[]) => void>();
  const calls: { name: string; args?: any }[] = [];
  let permission = 'prompt'; let promptResult = 'granted';
  let registrationGate: Promise<void> | undefined;
  const pushes = {
    addListener: async (name: string, callback: any) => { listeners.set(name, callback); return { remove: async () => { if (listeners.get(name) === callback) listeners.delete(name); } }; },
    checkPermissions: async () => ({ receive: permission }),
    requestPermissions: async () => { calls.push({ name: 'permission' }); permission = promptResult; return { receive: permission }; },
    register: async () => { calls.push({ name: 'native-register' }); listeners.get('registration')?.({ value: 'test-token-for-installation-123456789' }); },
    unregister: async () => { calls.push({ name: 'native-unregister' }); },
    removeAllDeliveredNotifications: async () => {}, createChannel: async () => {},
  };
  const db = { auth: { getUser: async () => ({ data: { user: { id: currentUser } } }) }, rpc: (name: string, args: any) => ({ abortSignal: async () => { calls.push({ name, args }); if (name === 'register_push_device_with_logout') await registrationGate; return { error: null }; } }) };
  const storage = new Map<string, string>();
  const exports: any = {};
  const source = fs.readFileSync('src/services/assignmentNotifications.ts', 'utf8').replace("import.meta.env.VITE_ANDROID_PUSH_CONFIGURED", "'true'");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, crypto: webcrypto, AbortSignal, TextEncoder, navigator: { get onLine() { return online; } }, localStorage: { getItem: (key: string) => storage.get(key) || null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
    require: (name: string) => name === '@capacitor/core' ? { Capacitor: { getPlatform: () => 'android' } } : name === '@capacitor/push-notifications' ? { PushNotifications: pushes } : { supabase: db },
  });
  return { exports, listeners, calls, setOnline: (value: boolean) => { online = value; }, blockRegistration: () => { let release: () => void; registrationGate = new Promise<void>(resolve => { release = resolve; }); return () => release!(); }, setUser: (id: string) => { currentUser = id; }, setPermission: (value: string) => { permission = value; }, setPromptResult: (value: string) => { promptResult = value; } };
}
test('Android registration requires permission and successful account-bound persistence; wrong-account taps are ignored', async () => {
  const h = clientHarness(); const opened: string[] = []; const statuses: string[] = [];
  const stop = await h.exports.listenForAssignmentPush(user1, (id: string) => opened.push(id), () => {}, (status: string) => statuses.push(status));
  assert.equal(h.calls.filter(call => call.name === 'permission').length, 1, 'first launch asks for Android notification permission');
  await h.exports.enableAssignmentPush(); await waitForRegistration(h.calls); await flush();
  assert.ok(h.calls.some(call => call.name === 'register_push_device_with_logout'));
  assert.equal(statuses.at(-1), 'enabled');
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user2, setlistId } } });
  assert.equal(opened.length, 0);
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user1, setlistId: 'bad-id' } } });
  assert.equal(opened.length, 0);
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user1, setlistId } } });
  assert.deepEqual(opened, [setlistId]);
  const oldRegistration = h.listeners.get('registration')!;
  stop(); h.setUser(user2);
  const count = h.calls.filter(call => call.name === 'register_push_device_with_logout').length;
  oldRegistration({ value: 'stale-registration-token-123456789' }); await flush();
  assert.equal(h.calls.filter(call => call.name === 'register_push_device_with_logout').length, count, 'stale account callbacks cannot register a device');
  await h.exports.disableAssignmentPush();
  assert.ok(h.calls.some(call => call.name === 'revoke_push_device_after_logout'));
  assert.ok(h.calls.some(call => call.name === 'native-unregister'));
});
test('logout waits for an in-flight registration before revoking the installation', async () => {
  const h = clientHarness();
  const release = h.blockRegistration();
  const stop = await h.exports.listenForAssignmentPush(user1, () => {}, () => {}, () => {});
  await h.exports.enableAssignmentPush(); await waitForRegistration(h.calls);
  const logout = h.exports.disableAssignmentPush(); await flush();
  assert.equal(h.calls.some(call => call.name === 'revoke_push_device_after_logout'), false, 'revocation must follow an already-started registration');
  release(); await logout;
  const names = h.calls.map(call => call.name);
  assert.ok(names.indexOf('revoke_push_device_after_logout') > names.indexOf('register_push_device_with_logout'));
  stop();
});
test('offline logout clears native registration and retries server revocation after reconnect', async () => {
  const h = clientHarness();
  h.setPermission('granted');
  const stop = await h.exports.listenForAssignmentPush(user1, () => {}, () => {}, () => {});
  await waitForRegistration(h.calls);
  const registration = h.calls.find(call => call.name === 'register_push_device_with_logout')!;
  assert.ok(registration);
  h.setOnline(false);
  await h.exports.disableAssignmentPush();
  assert.ok(h.calls.some(call => call.name === 'native-unregister'));
  assert.equal(h.calls.some(call => call.name === 'revoke_push_device_after_logout'), false);
  h.setOnline(true);
  await h.exports.flushPendingPushRevocations();
  const revoke = h.calls.find(call => call.name === 'revoke_push_device_after_logout')!;
  assert.equal(revoke.args.p_device_id, registration.args.p_device_id);
  const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(revoke.args.p_logout_proof))).toString('hex');
  assert.equal(hash, registration.args.p_logout_hash);
  await h.exports.flushPendingPushRevocations();
  assert.equal(h.calls.filter(call => call.name === 'revoke_push_device_after_logout').length, 1);
  stop();
});

test('denied notification permission never registers a token', async () => {
  const h = clientHarness(); h.setPermission('denied');
  assert.equal(await h.exports.enableAssignmentPush(), 'denied');
  assert.equal(h.calls.some(call => call.name === 'native-register'), false);
});

test('first-launch permission is requested once and does not register a signed-out device', async () => {
  const h = clientHarness();
  await Promise.all([h.exports.requestInitialPushPermission(), h.exports.requestInitialPushPermission()]);
  assert.equal(h.calls.filter(call => call.name === 'permission').length, 1);
  assert.equal(h.calls.some(call => call.name === 'native-register'), false);
  const stop = await h.exports.listenForAssignmentPush(user1, () => {}, () => {}, () => {});
  await waitForRegistration(h.calls);
  assert.ok(h.calls.some(call => call.name === 'register_push_device_with_logout'));
  assert.equal(h.calls.filter(call => call.name === 'permission').length, 1); stop();
});

test('declining the launch prompt is respected on subsequent launches', async () => {
  const h = clientHarness(); h.setPromptResult('denied');
  assert.equal(await h.exports.requestInitialPushPermission(), 'denied');
  await h.exports.requestInitialPushPermission();
  const stop = await h.exports.listenForAssignmentPush(user1, () => {}, () => {}, () => {});
  assert.equal(h.calls.filter(call => call.name === 'permission').length, 1);
  assert.equal(h.calls.some(call => call.name === 'native-register'), false); stop();
});

test('calendar and recognition push taps route only the matching signed-in account', async () => {
  const h = clientHarness(), opened: string[] = [];
  const stop = await h.exports.listenForAssignmentPush(user1, () => {}, () => {}, () => {}, undefined, (kind: string) => opened.push(kind));
  for (const kind of ['birthday','event','anniversary','recognition']) {
    h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user2, kind, notificationId: setlistId } } });
    h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user1, kind, notificationId: 'bad-id' } } });
    h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { userId: user1, kind, notificationId: setlistId } } });
  }
  assert.deepEqual(opened, ['birthday','event','anniversary','recognition']); stop();
});
test('announcement pushes refresh and open the inbox only for their own account', async () => {
  const h = clientHarness(); let refreshed = 0, opened = 0;
  const stop = await h.exports.listenForAssignmentPush(user1, () => assert.fail('An announcement has no setlist'), () => refreshed++, () => {}, () => opened++);
  const data = { userId: user1, kind: 'announcement', notificationId: setlistId };
  h.listeners.get('pushNotificationReceived')!({ data });
  assert.equal(refreshed, 1);
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { ...data, userId: user2 } } });
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { ...data, notificationId: 'bad-id' } } });
  assert.equal(opened, 0);
  h.listeners.get('pushNotificationActionPerformed')!({ notification: { data } });
  assert.equal(opened, 1); assert.equal(refreshed, 2); stop();
});
function workerHarness(secrets: Record<string, string>, rpc: (name: string, args: any) => Promise<any>, fetcher: typeof fetch) {
  let handler: (request: Request) => Promise<Response>;
  const source = fs.readFileSync('supabase/functions/assignment-notifications/index.ts', 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports: {}, Request, Response, TextEncoder, Uint8Array, crypto: webcrypto, URLSearchParams, AbortSignal, btoa, atob, fetch: fetcher,
    Deno: { env: { get: (name: string) => secrets[name] }, serve: (callback: any) => { handler = callback; } },
    require: () => ({ createClient: () => ({ rpc }) }),
  });
  return (request: Request) => handler!(request);
}
test('notification dispatcher rejects unauthenticated requests without sending messages', async () => {
  let outbound = 0;
  const handler = workerHarness({ NOTIFICATIONS_CRON_SECRET: 'test-server-secret' }, async () => { throw new Error('No database work allowed'); }, (async () => { outbound++; throw new Error('No requests allowed'); }) as any);
  assert.equal((await handler(new Request('https://example.test', { method: 'GET' }))).status, 405);
  assert.equal((await handler(new Request('https://example.test', { method: 'POST' }))).status, 401);
  assert.equal(outbound, 0);
});
test('dispatcher sends only claimed device deliveries and acknowledges provider outcomes', async () => {
  const keys = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const privateKey = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64');
  const account = { client_email: 'test@example.test', project_id: 'test-project', private_key: `-----BEGIN PRIVATE KEY-----\n${privateKey}\n-----END PRIVATE KEY-----` };
  for (const outcome of ['sent', 'retry', 'invalid']) for (const kind of ['assigned', 'announcement', 'birthday', 'event', 'anniversary', 'recognition']) {
    const standalone = kind !== 'assigned';
    const acknowledgements: any[] = [];
    const handler = workerHarness({ NOTIFICATIONS_CRON_SECRET: 'test-server-secret', FCM_SERVICE_ACCOUNT_JSON: JSON.stringify(account) }, async (name, args) => {
      if (name === 'claim_assignment_pushes') return { data: [{ delivery_id: 1, lease_id: setlistId, notification_id: setlistId, token: 'test-device-token', user_id: user1, setlist_id: standalone ? null : setlistId, title: 'Assignment', body: 'Assigned for Sunday', kind }], error: null };
      acknowledgements.push(args); return { error: null };
    }, (async (url: any, options: any) => {
      if (String(url).includes('oauth2.googleapis.com')) return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
      const payload = JSON.parse(options.body);
      assert.equal(payload.message.data.userId, user1); assert.equal(payload.message.data.setlistId, standalone ? undefined : setlistId);
      if (standalone) assert.equal(payload.message.data.kind, kind);
      assert.equal(payload.message.android.priority, 'high');
      assert.equal(payload.message.notification.title, 'QNLBC');
      assert.equal(payload.message.notification.body, 'Open the app to view your notification.');
      assert.equal(payload.message.android.notification.tag, setlistId);
      if (outcome === 'sent') return Response.json({ name: 'messages/test' });
      return Response.json({ error: { details: outcome === 'invalid' ? [{ errorCode: 'UNREGISTERED' }] : [] } }, { status: outcome === 'invalid' ? 404 : 503 });
    }) as any);
    const response = await handler(new Request('https://example.test', { method: 'POST', headers: { 'x-notification-secret': 'test-server-secret' } }));
    assert.equal(response.status, 200); assert.equal(acknowledgements[0].result, outcome);
  }
});

function accountHandler(kind: 'create' | 'update') {
  let handler: (request: Request) => Promise<Response>;
  const recorded: any[] = [];
  const personId = '00000000-0000-0000-0000-000000000010';
  const admin = {
    rpc: async () => ({ data: new Date(Date.now() + 60_000).toISOString() }),
    auth: { getUser: async () => ({ data: { user: { id: user1 } } }), admin: {
      getUserById: async () => ({ data: { user: { id: user2, app_metadata: { directory_member_id: personId, provider: 'email' } } } }),
      createUser: async (payload: any) => { recorded.push(payload); return { data: { user: { id: user2 } }, error: null }; },
      updateUserById: async (_id: string, payload: any) => { recorded.push(payload); return { error: null }; },
    } },
    from: (table: string) => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: table === 'profiles' ? { active: true, role: 'admin' } : { id: personId, name: 'Canonical directory name', active: true }, error: null }) }),
  };
  const source = fs.readFileSync(`supabase/functions/admin-${kind}-user/index.ts`, 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports: {}, Request, Response, Deno: { env: { get: () => 'test-value' }, serve: (callback: any) => { handler = callback; } }, require: (name: string) => name.includes('accountCodes') ? accountCodes : { createClient: () => admin },
  });
  return { personId, recorded, call: (body: any) => handler!(new Request('https://example.test', { method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })) };
}
test('an administrator can create unlinked accounts without guessing directory identity', async () => {
  const h = accountHandler('create');
  assert.equal((await h.call({ username: 'legacy_user', displayName: 'Legacy name' })).status, 200);
  assert.equal(h.recorded[0].user_metadata.display_name, 'Legacy name');
  assert.equal(h.recorded[0].app_metadata.directory_member_id, undefined);
  assert.match(h.recorded[0].password, /^[a-f0-9]{64}$/);
});
test('new account requests use the canonical directory identity', async () => {
  const h = accountHandler('create');
  assert.equal((await h.call({ username: 'new_user', displayName: 'Ignored guess', directoryMemberId: h.personId })).status, 200);
  assert.equal(h.recorded[0].user_metadata.display_name, 'Canonical directory name');
  assert.equal(h.recorded[0].app_metadata.directory_member_id, h.personId);
});
test('older APK account edits preserve existing directory links and provider metadata', async () => {
  const h = accountHandler('update');
  assert.equal((await h.call({ userId: user2, username: 'updated_user', displayName: 'Ignored old-client name' })).status, 200);
  assert.equal(h.recorded[0].app_metadata.directory_member_id, h.personId);
  assert.equal(h.recorded[0].app_metadata.provider, 'email');
  assert.equal(h.recorded[0].user_metadata.display_name, 'Canonical directory name');
});
