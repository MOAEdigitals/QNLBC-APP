import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const id = '11111111-1111-4111-8111-111111111111';
const origin = 'https://qnlbc-media.aigems2026.workers.dev';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aNy0AAAAASUVORK5CYII=', 'base64');
function fixture({ active = true, authenticated = true, accessible = true } = {}) {
  const objects = new Map<string, any>();
  let authCalls = 0, now = Date.now();
  const worker = runInNewContext(readFileSync('cloudflare/media-worker.mjs', 'utf8').replace('export default', 'worker ='), {
    Response, Headers, URL, Uint8Array, DataView, TextEncoder, AbortSignal, Date: { now: () => now }, crypto: webcrypto,
    fetch: async (url: string, options: any) => {
      authCalls++;
      const actor = options.headers.Authorization;
      assert.match(actor, /^Bearer (test|other|admin)$/);
      if (url.includes('/auth/')) {
        const user = actor === 'Bearer test' ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' : 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        return Response.json({ id: user }, { status: authenticated ? 200 : 401 });
      }
      if (url.includes('/profiles?')) return Response.json([{ active, role: actor === 'Bearer admin' ? 'admin' : 'user' }]);
      assert.ok(url.includes('deleted_at=is.null'));
      return Response.json(accessible ? [{ id, type: 'sunday', title: 'Internal <script>name</script>', service_date: '2026-11-01' }] : []);
    },
  });
  const env = { SUPABASE_PUBLISHABLE_KEY: 'public-test', PRIVATE_MEDIA_BUCKET: {
    async put(key: string, bytes: Uint8Array, options: any) {
      if (objects.has(key) && options.onlyIf) return null;
      const object = { key, size: bytes.length, customMetadata: options.customMetadata, body: bytes };
      objects.set(key, object);
      return object;
    },
    async head(key: string) { return objects.get(key) || null; },
    async get(key: string) { return objects.get(key) || null; },
    async list({ prefix }: { prefix: string }) { return { objects: [...objects.values()].filter(object => object.key.startsWith(prefix)) }; },
    async delete(key: string) { objects.delete(key); },
  } };
  const manage = '/api/share-setlist?setlist=' + id;
  const send = (path = manage, init?: RequestInit) => worker.fetch(new Request(new URL(path, origin),
    init || { method: 'POST', headers: { Origin: 'https://moaedigitals.github.io', Authorization: 'Bearer test', 'Content-Type': 'image/png' }, body: png }), env) as Promise<Response>;
  return { send, manage, objects, authCalls: () => authCalls, advance: (ms: number) => { now += ms; } };
}

test('public previews use a private bucket, fixed metadata, and a Worker URL for the image', async () => {
  const f = fixture();
  const created = await f.send();
  assert.equal(created.status, 200);
  const first = await created.json();
  const path = new URL(first.url).pathname, calls = f.authCalls();
  assert.match(path, /^\/share\/v3\//);
  assert.equal(f.objects.size, 1);
  const page = await f.send(path, { headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('Cache-Control'), 'private, no-store');
  assert.match(html, /property="og:image"/);
  assert.ok(html.includes(first.url + '/image.png'));
  assert.ok(!html.includes('r2.dev'));
  assert.ok(html.includes('location.replace("https://moaedigitals.github.io/QNLBC-APP/?setlist=' + id + '#home")'));
  assert.ok(html.includes('Sunday Service · 2026-11-01'));
  assert.ok(!html.includes('Internal'));
  assert.ok(!html.includes('Bearer test'));
  assert.ok(page.headers.get('Content-Security-Policy')?.includes("frame-ancestors 'none'"));
  const image = await f.send(path + '/image.png', {});
  assert.equal(image.headers.get('Content-Type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  const head = await f.send(path + '/image.png', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal(f.authCalls(), calls, 'public crawlers read the saved snapshot without database credentials');
  assert.equal((await f.send(path, { headers: { Origin: 'https://www.facebook.com' } })).status, 200);
  assert.equal((await f.send(path + '/image.png', { headers: { Origin: 'https://www.facebook.com' } })).status, 200);
  assert.equal((await f.send(path.replace(/.$/, path.endsWith('a') ? 'b' : 'a'), {})).status, 404);
});

test('only preview owners and admins can list or revoke links, and expiration blocks page and image', async () => {
  const f = fixture();
  const first = await (await f.send()).json();
  const token = new URL(first.url).pathname.split('/').at(-1);
  const manage = (actor: string, method = 'GET') => f.send(f.manage + (method === 'DELETE' ? '&preview=' + token : ''),
    { method, headers: { Authorization: 'Bearer ' + actor } });
  assert.deepEqual((await (await manage('other')).json()).previews, []);
  assert.deepEqual((await (await manage('test')).json()).previews, [first]);
  assert.deepEqual((await (await manage('admin')).json()).previews, [first]);
  assert.equal((await manage('other', 'DELETE')).status, 404);
  assert.equal((await manage('admin', 'DELETE')).status, 200);
  assert.equal((await f.send(first.url, {})).status, 404);
  assert.equal((await f.send(first.url + '/image.png', {})).status, 404);
  const fresh = await (await f.send()).json();
  assert.notEqual(first.url, fresh.url, 'recreating a preview cannot restore a revoked URL');
  f.advance(7 * 86400000 + 1);
  assert.equal((await f.send(fresh.url, {})).status, 404);
  assert.equal((await f.send(fresh.url + '/image.png', {})).status, 404);
  assert.deepEqual((await (await manage('test')).json()).previews, []);
});

test('preview creation enforces authentication, active account, RLS, origin, image type and size', async () => {
  for (const options of [{ authenticated: false }, { active: false }, { accessible: false }]) {
    const f = fixture(options); assert.ok([401,403,404].includes((await f.send()).status)); assert.equal(f.objects.size, 0);
  }
  const f = fixture();
  const base = { Authorization: 'Bearer test', 'Content-Type': 'image/png' };
  for (const [headers, body, status] of [
    [{ ...base, Authorization: '' }, png, 401],
    [{ ...base, Origin: 'https://evil.example' }, png, 403],
    [{ ...base, 'Content-Type': 'image/svg+xml' }, '<svg/>', 415],
    [base, 'not a PNG', 415],
    [base, new Uint8Array(3 * 1024 * 1024 + 1), 413],
  ] as const) assert.equal((await f.send(undefined, { method: 'POST', headers, body: body as any })).status, status);
  assert.equal(f.objects.size, 0);
  assert.equal((await f.send('/share/guess', {})).status, 404);
});

test('preview client rejects unrelated URLs before sharing or revocation', async () => {
  const exports: any = {};
  const goodUrl = origin + '/share/v3/' + 'a'.repeat(64) + '/' + 'b'.repeat(32);
  const expiresAt = Date.now() + 86400000;
  let returned = goodUrl, requests = 0;
  runInNewContext(ts.transpileModule(readFileSync('src/services/setlistPreview.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, URL, URLSearchParams, AbortSignal, Error,
    require: () => ({
      MEDIA_WORKER_ORIGIN: origin,
      mediaWorkerRequest: async (path: string, init: RequestInit) => {
        requests++;
        const query = new URL(path, origin).searchParams;
        assert.equal(query.get('setlist'), id);
        if (init.method === 'DELETE') {
          assert.equal(query.get('preview'), 'b'.repeat(32));
          return Response.json({ revoked: true });
        }
        return Response.json({ url: returned, expiresAt });
      },
    }),
  });
  const image = new File([png], 'card.png', { type: 'image/png' });
  assert.equal((await exports.createSetlistPreview(id, image)).url, goodUrl);
  await exports.revokeSetlistPreview(id, goodUrl);
  returned = 'https://evil.example/';
  await assert.rejects(exports.createSetlistPreview(id, image), /verified/);
  await assert.rejects(exports.revokeSetlistPreview(id, returned), /verified/);
  await assert.rejects(exports.createSetlistPreview(id, new File(['x'], 'bad.svg', { type: 'image/svg+xml' })));
  assert.equal(requests, 3);
});

test('share dialog creates a preview on request, then shares one clickable URL without a file attachment', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://moaedigitals.github.io/QNLBC-APP/' });
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
  const old = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  keys.forEach(key => Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[key] }));
  const require = createRequire(import.meta.url), React = require('react'), { act } = React;
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  const exports: any = {}, shares: any[] = []; let creates = 0;
  const preview = `${origin}/share/v3/${'a'.repeat(64)}/${'b'.repeat(32)}`;
  let capturedPublicCard = false, revoked = false;
  runInNewContext(ts.transpileModule(readFileSync('src/components/SetlistShareDialog.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, {
    exports, document, File, Error, URL: { createObjectURL: () => 'blob:card', revokeObjectURL() {} },
    require: (name: string) => name.endsWith('AnimatedIcons') ? new Proxy({}, {get:()=>()=>null}) : name.endsWith('/clipboard') ? {copyWithFeedback:async()=>true} : name.includes('html-to-image') ? {
      toBlob: async (node: HTMLElement) => { if (node.dataset.public) capturedPublicCard = true; return new Blob([png], { type: 'image/png' }); },
    }
      : name.includes('SetlistShareCard') ? {
        SetlistShareCard: React.forwardRef((_: any, ref: any) => React.createElement('div', { ref })),
        PublicSetlistPreviewCard: React.forwardRef((props: any, ref: any) => {
          assert.deepEqual(Object.keys(props).sort(), ['date', 'type']);
          return React.createElement('div', { ref, 'data-public': 'true' });
        }),
      }
      : name.includes('setlistSharing') ? { setlistShareUrl: () => 'https://moaedigitals.github.io/QNLBC-APP/?setlist=test#home', setlistTitle: () => 'Sunday Service' }
      : name.includes('setlistPreview') ? {
        listSetlistPreviews: async () => [],
        createSetlistPreview: async (receivedId: string) => { creates++; assert.equal(receivedId, id); return { url: preview, expiresAt: Date.now() + 86400000 }; },
        revokeSetlistPreview: async (setlist: string, url: string) => { assert.equal(setlist, id); assert.equal(url, preview); revoked = true; },
      }
      : name.includes('setlistShare') ? { shareSetlistContent: async (...args: any[]) => { shares.push(args); return 'shared'; } }
      : name.includes('useBackLayer') ? { useBackLayer() {} } : require(name),
  });
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === label)!;
  try {
    await act(async () => root.render(React.createElement(exports.SetlistShareDialog, { item: { id, date: '2026-11-01', presider: 'Private Name' }, songs: [], onClose() {} })));
    assert.equal(creates, 0, 'opening local preview does not publish a card');
    assert.ok(button('Share app link'));
    await act(async () => button('Review public preview').click());
    assert.equal(creates, 0, 'reviewing does not publish a card');
    await act(async () => button('Create preview link').click());
    assert.ok(capturedPublicCard);
    assert.equal(creates, 1); assert.equal(shares.length, 0, 'network preparation does not consume the share gesture');
    assert.equal(document.querySelector<HTMLInputElement>('[aria-label="Setlist link"]')!.value, preview);
    assert.ok(button('Copy preview link'));
    await act(async () => button('Share preview link').click());
    assert.equal(shares.length, 1); assert.equal(shares[0][1], preview); assert.equal(shares[0].length, 2, 'no file is sent for Messenger to discard its caption');
    await act(async () => button('Revoke').click());
    assert.ok(revoked);
    assert.ok(!button('Share preview link'));
  } finally {
    await act(() => root.unmount()); dom.window.close();
    keys.forEach((key, index) => { if (old[index]) Object.defineProperty(globalThis, key, old[index]!); else delete (globalThis as any)[key]; });
  }
});
