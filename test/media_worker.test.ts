import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';

const origin = 'https://qnlbc-media.aigems2026.workers.dev';
const appOrigin = 'https://moaedigitals.github.io';
function fixture({ active = true, canUpload = true, authenticated = true } = {}) {
  const objects = new Map<string, any>();
  const legacy = new Map<string, any>();
  let writes = 0, streams = 0, privateReads = 0, now = Date.now();
  const worker = runInNewContext(readFileSync('cloudflare/media-worker.mjs', 'utf8').replace('export default', 'worker ='), {
    Response, Headers, URL, Uint8Array, TextEncoder, Date: { now: () => now }, AbortSignal, crypto: webcrypto,
    fetch: async (url: string) => url.includes('/auth/')
      ? Response.json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }, { status: authenticated ? 200 : 401 })
      : Response.json([{ active, role: 'user', can_upload: canUpload }]),
  });
  const readBucket = (entries: Map<string, any>) => ({
    async head(key: string) { return entries.get(key) || null; },
    async get(key: string, options?: { range: { offset: number; length: number } }) {
      const object = entries.get(key);
      if (!object) return null;
      const range = options?.range;
      return { body: range ? object.body.slice(range.offset, range.offset + range.length) : object.body };
    },
  });
  const env = {
    SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
    MEDIA_SIGNING_SECRET: 'test-only-factory-fixture-secret-32-bytes',
    AUDIO_BUCKET: readBucket(legacy),
    PRIVATE_MEDIA_BUCKET: {
      ...readBucket(objects),
      async head(key: string) { privateReads++; return objects.get(key) ?? null; },
      async put(key: string, value: Uint8Array | ReadableStream, options: any) {
        if (objects.has(key) && options.onlyIf) return null;
        if (value instanceof ReadableStream) streams++;
        const bytes = new Uint8Array(await new Response(value as BodyInit).arrayBuffer());
        // R2 rejects a body that does not match the given checksum.
        const actual = Buffer.from(await webcrypto.subtle.digest('SHA-256', bytes)).toString('hex');
        if (options.sha256 !== undefined && options.sha256 !== actual) throw new Error('BadDigest');
        writes++;
        const object = { size: bytes.length, body: bytes, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata };
        objects.set(key, object);
        return object;
      },
    },
  };
  const send = (path: string, init?: RequestInit) => worker.fetch(new Request(new URL(path, origin), init), env) as Promise<Response>;
  const upload = (headers: Record<string, string> = {}, body = 'audio') => send('/api/upload-private-media', {
    method: 'POST', headers: { Origin: appOrigin, Authorization: 'Bearer test', 'Content-Type': 'audio/webm', ...headers }, body,
  });
  const sign = (key: string, authorization = 'Bearer test') =>
    send('/api/media-access?key=' + encodeURIComponent(key), { method: 'POST', headers: { Origin: appOrigin, Authorization: authorization } });
  return { objects, legacy, writes: () => writes, streams: () => streams, privateReads: () => privateReads, advance: (ms: number) => { now += ms; }, send, upload, sign };
}

test('private uploads issue stable references, enforce upload permissions and do not write into the legacy bucket', async () => {
  const f = fixture();
  const response = await f.upload();
  assert.match(response.headers.get('Server-Timing') ?? '', /^auth;dur=\d+, receive;dur=\d+, hash;dur=\d+, storage;dur=\d+$/);
  const first = await response.json();
  assert.equal(f.privateReads(), 0, 'a completed new write includes metadata');
  const retry = await (await f.upload()).json();
  assert.equal(f.privateReads(), 1, 'an identical upload checks the existing object');
  assert.equal(first.url, retry.url);
  assert.equal(first.url, origin + '/media/worship_media/verified/' + first.sha256);
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  assert.equal(first.size, 5);
  assert.equal(f.writes(), 1);
  assert.equal(f.legacy.size, 0);
  assert.equal((await f.send(first.url)).status, 403);
  assert.equal((await f.send('/api/upload-media', { method: 'POST', body: 'audio' })).status, 426);
  for (const options of [{ authenticated: false }, { active: false }, { canUpload: false }]) {
    const restricted = fixture(options);
    assert.ok([401, 403].includes((await restricted.upload()).status));
    assert.equal(restricted.writes(), 0);
  }
  assert.equal((await f.upload({ Authorization: '' })).status, 401);
  assert.equal((await f.upload({ Origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await f.upload({}, '')).status, 400);
  assert.equal((await f.upload({ 'Content-Type': 'text/html' })).status, 415);
  assert.equal((await f.upload({ 'Content-Length': String(51 * 1024 * 1024) })).status, 413);
});

test('uploads with a client hash stream into storage, which checks the hash', async () => {
  const f = fixture();
  const sha256 = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('audio'))).toString('hex');
  const post = (hash: string, length = '5') => f.send('/api/upload-private-media?sha256=' + hash, {
    method: 'POST', body: 'audio', headers: { Origin: appOrigin, Authorization: 'Bearer test', 'Content-Type': 'audio/mpeg', 'Content-Length': length },
  });
  const saved = await (await post(sha256)).json();
  assert.equal(saved.sha256, sha256);
  assert.equal(saved.size, 5);
  assert.equal(f.streams(), 1);
  assert.equal((await post(sha256)).status, 200, 'an identical upload reuses the stored recording');
  assert.equal(f.writes(), 1);
  assert.equal((await post('a'.repeat(64))).status, 503);
  assert.equal((await post(sha256, String(51 * 1024 * 1024))).status, 413);
  assert.equal(f.objects.size, 1);
});

test('only active members obtain expiring playback grants and private downloads, including legacy recordings and ranges', async () => {
  const f = fixture({ canUpload: false });
  const key = 'worship_media/old é track.mp3';
  f.legacy.set(key, { size: 5, body: new TextEncoder().encode('audio'), httpMetadata: { contentType: 'audio/mpeg' } });
  assert.equal((await f.sign(key, '')).status, 401);
  assert.equal((await fixture({ active: false }).sign(key)).status, 403);
  assert.equal((await f.sign('setlist_previews_v3/snapshot')).status, 400);
  const grant = await (await f.sign(key)).json();
  assert.match(grant.url, /\/media\/worship_media\/old%20%C3%A9%20track\.mp3\?expires=/);
  const full = await f.send(grant.url);
  assert.equal(full.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(await full.text(), 'audio');
  const head = await f.send(grant.url, { method: 'HEAD' });
  assert.equal(head.headers.get('Content-Length'), '5');
  assert.equal(await head.text(), '');
  const part = await f.send(grant.url, { headers: { Range: 'bytes=1-3', Origin: appOrigin } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 1-3/5');
  assert.equal(await part.text(), 'udi');
  const unsatisfiable = await f.send(grant.url, { headers: { Range: 'bytes=20-' } });
  assert.equal(unsatisfiable.status, 416);
  assert.equal(unsatisfiable.headers.get('Content-Range'), 'bytes */5');
  assert.equal((await f.send(grant.url.replace('/old', '/new'))).status, 403);
  f.advance(601000);
  assert.equal((await f.send(grant.url)).status, 403);
});

test('client translates stored legacy references into signed Worker requests while leaving ordinary links untouched', async () => {
  const exports: any = {};
  let requested = 0;
  let playbackError: { status: number; error: string } | undefined;
  let uploadResponse = async (_init: RequestInit) => Response.json({ error: 'Not found.' }, { status: 404 });
  const signed = new URL(origin + '/media/worship_media/legacy.mp3');
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  signed.search = new URLSearchParams({ expires: String(expiresAt), sig: 'f'.repeat(64) }).toString();
  const code = ts.transpileModule(readFileSync('src/services/r2Media.ts', 'utf8').replaceAll('import.meta.env', '({})'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, {
    exports, URL, Headers, AbortSignal, AbortController, DOMException, setTimeout, clearTimeout, crypto, performance,
    require: (name: string) => name === '../supabase'
      ? { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) } } }
      : name === './diagnostics' ? { recordTrackUploadTiming() {} }
      : { resolveMediaUrl: (url: string) => url },
    fetch: async (url: URL, init: RequestInit) => {
      if (url.pathname === '/api/upload-private-media') {
        return uploadResponse(init);
      }
      requested++;
      assert.equal(url.pathname, '/api/media-access');
      assert.equal(url.searchParams.get('key'), 'worship_media/legacy.mp3');
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test');
      if (playbackError) return Response.json({ error: playbackError.error }, { status: playbackError.status });
      return Response.json({ url: signed.href, expiresAt });
    },
  });
  assert.equal(await exports.getMediaPlaybackUrl('https://example.test/track.mp3'), 'https://example.test/track.mp3');
  assert.equal(requested, 0);
  const reference = 'https://pub-aaa45e93104541548f563b3496acae00.r2.dev/worship_media/legacy.mp3';
  assert.equal(await exports.getMediaPlaybackUrl(reference), signed.href);
  assert.equal(requested, 1);
  signed.hostname = 'elsewhere.example';
  await assert.rejects(exports.getMediaPlaybackUrl(reference), /could not be verified/);

  playbackError = { status: 404, error: 'Not found.' };
  assert.equal(await exports.getMediaPlaybackUrl(reference), reference);
  await assert.rejects(exports.getMediaPlaybackUrl(origin + '/media/worship_media/legacy.mp3'), /Not found/);
  playbackError = { status: 404, error: 'Recording unavailable.' };
  await assert.rejects(exports.getMediaPlaybackUrl(reference), /Recording unavailable/);
  playbackError = { status: 403, error: 'Access denied.' };
  await assert.rejects(exports.getMediaPlaybackUrl(reference), /Access denied/);
  await assert.rejects(
    exports.uploadVerifiedR2(new Blob(['synthetic track'], { type: 'audio/mpeg' }), 'track.mp3'),
    /File uploads are unavailable.*existing link/,
  );

  const upload = new AbortController();
  const phases: string[] = [];
  let beginRequest!: () => void;
  const requestStarted = new Promise<void>(resolve => { beginRequest = resolve; });
  uploadResponse = async (init: RequestInit) => new Promise<Response>((_, reject) => {
    const signal = init.signal!;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    beginRequest();
  });
  const pending = exports.uploadVerifiedR2(new Blob(['synthetic track']), 'track.mp3', {
    signal: upload.signal,
    onPhase: (phase: string) => phases.push(phase),
  });
  await requestStarted;
  assert.deepEqual(phases, ['authorizing', 'uploading']);
  upload.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(phases, ['authorizing', 'uploading']);
});
