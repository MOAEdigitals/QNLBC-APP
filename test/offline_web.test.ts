import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const origin = 'https://church.example';

function loadWorker(fetcher: (request: { url: string }) => Promise<unknown>, saved: Record<string, unknown>) {
  const listeners: Record<string, (event: any) => void> = {};
  const deleted: string[] = [];
  const names = ['qnlbc-shell-a', 'qnlbc-shell-b', 'qnlbc-bible-text-v1', 'qnlbc-shell-now'];
  runInNewContext(source('scripts/offline-sw.js').replace('__BUILD__', 'now').replace('__FILES__', '[]'), {
    URL, Promise, setTimeout: (run: () => void) => { setTimeout(run, 5); }, fetch: fetcher, Request: class {},
    caches: {
      match: async (key: any) => saved[key.url ?? key],
      keys: async () => names,
      delete: async (key: string) => { deleted.push(key); },
      open: async () => ({ put: async () => {} }),
    },
    self: { registration: { scope: `${origin}/app/` }, clients: { claim: async () => {} },
      addEventListener: (type: string, run: (event: any) => void) => { listeners[type] = run; } },
  });
  const request = (path: string, mode = 'cors') => {
    let answer: Promise<unknown> | undefined;
    listeners.fetch({ request: { url: path.startsWith('http') ? path : origin + path, method: 'GET', mode }, respondWith: (value: Promise<unknown>) => { answer = value; } });
    return answer;
  };
  return { listeners, request, deleted };
}

test('the web app opens from its saved copy when offline or stalled, and prefers the newest version online', async () => {
  const saved = { [`${origin}/app/`]: { clone: () => 'saved' } };
  assert.equal(await loadWorker(async () => { throw new Error('offline'); }, saved).request('/app/', 'navigate'), 'saved');
  assert.equal(await loadWorker(() => new Promise(() => {}), saved).request('/app/', 'navigate'), 'saved');
  const fresh = { ok: true };
  assert.equal(await loadWorker(async () => fresh, saved).request('/app/', 'navigate'), fresh);
});

test('church data, commentaries and other pages never pass through the offline worker', () => {
  const { request } = loadWorker(async () => ({}), {});
  for (const path of ['https://db.example/rest/v1/songs', '/app/bible/commentary/mhc/JHN/1.json', '/other/assets/a.js']) assert.equal(request(path), undefined);
  assert.equal(request('/app/privacy.html', 'navigate'), undefined);
});

test('a new version clears old app files but keeps the previous build and the Bible', async () => {
  const { listeners, deleted } = loadWorker(async () => ({}), {});
  let done: Promise<unknown> | undefined;
  listeners.activate({ waitUntil: (work: Promise<unknown>) => { done = work; } });
  await done;
  assert.deepEqual(deleted, ['qnlbc-shell-a']);
});

test('opening the app does not erase the saved Bible', () => {
  assert.doesNotMatch(source('index.html'), /caches\.delete|unregister/);
  assert.match(source('src/utils/storage.ts'), /if \(!key\.startsWith\('qnlbc-'\)\) caches\.delete\(key\)/);
});

test('the saved copy stays view-only until fresh records replace it', () => {
  const app = source('src/App.tsx');
  assert.match(app, /if \(savedCopyShownRef\.current\) return false;/);
  const refresh = app.slice(app.indexOf('const refreshSavedCopy ='), app.indexOf('const checked ='));
  assert.ok(refresh.indexOf('await Promise.all') < refresh.indexOf('setReadOnly(false)'));
});
