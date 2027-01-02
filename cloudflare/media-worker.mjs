const ORIGINS = new Set(['http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:5173', 'http://127.0.0.1:5173', 'https://localhost', 'http://localhost', 'capacitor://localhost']);
const MAX_BYTES = 50 * 1024 * 1024;
const PREVIEW_LIMIT = 3 * 1024 * 1024;
const PLAYBACK_SECONDS = 10 * 60;
const PREVIEW_MS = 7 * 86400 * 1000;
const SUPABASE_URL = 'https://gprarwhcvqxjguswmkbe.supabase.co';
const APP_URL = 'https://moaedigitals.github.io/QNLBC-APP/';
const WORKER_ORIGIN = 'https://qnlbc-media.aigems2026.workers.dev';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_KEY = /^worship_media\/(?:verified\/[a-f0-9]{64}|[^/\\\u0000-\u001f\u007f]{1,255})$/u;
const SHARE_PATH = /^\/share\/v3\/([a-f0-9]{64})\/([a-f0-9]{32})(\/image\.png)?$/;
const PNG_HEADER = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82];
const encoder = new TextEncoder();
const toHex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
const digest = async data => toHex(await crypto.subtle.digest('SHA-256', data));

function allowedOrigin(origin, env) {
  if (ORIGINS.has(origin)) return true;
  try { return origin === new URL(env.APP_URL || APP_URL).origin; }
  catch { return false; }
}

function responseHeaders(request, env) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    Vary: 'Origin',
  });
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigin(origin, env)) headers.set('Access-Control-Allow-Origin', origin);
  return headers;
}

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function requireMember(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) throw new RequestError(401, 'Please sign in.');
  if (!env.SUPABASE_PUBLISHABLE_KEY) throw new RequestError(503, 'Authentication is unavailable.');
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: authorization };
  const supabase = new URL(env.SUPABASE_URL || SUPABASE_URL).origin;
  const auth = await fetch(supabase + '/auth/v1/user', { headers, signal: AbortSignal.timeout(15000) });
  if (auth.status === 401 || auth.status === 403) throw new RequestError(401, 'Please sign in again.');
  if (!auth.ok) throw new RequestError(503, 'Could not verify the account.');
  const user = await auth.json();
  if (!UUID.test(user.id)) throw new RequestError(401, 'Please sign in again.');
  const result = await fetch(supabase + '/rest/v1/profiles?id=eq.' + user.id + '&select=active,role,can_upload',
    { headers, signal: AbortSignal.timeout(15000) });
  if (!result.ok) throw new RequestError(503, 'Could not verify the account.');
  const [profile] = await result.json();
  if (!profile?.active) throw new RequestError(403, 'An active account is required.');
  return { user, profile, headers, supabase };
}

async function readBytes(request, max, label) {
  if (Number(request.headers.get('Content-Length')) > max) throw new RequestError(413, label + ' is too large.');
  if (!request.body) throw new RequestError(400, label + ' is empty.');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new RequestError(413, label + ' is too large.');
    }
    chunks.push(value);
  }
  if (!size) throw new RequestError(400, label + ' is empty.');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function mediaPath(key) {
  return '/media/' + key.split('/').map(encodeURIComponent).join('/');
}

function mediaKey(path) {
  try {
    const key = path.slice('/media/'.length).split('/').map(decodeURIComponent).join('/');
    return MEDIA_KEY.test(key) && key !== 'worship_media/.' && key !== 'worship_media/..' ? key : null;
  } catch { return null; }
}

async function signingKey(env) {
  if (!env.PRIVATE_MEDIA_BUCKET || typeof env.MEDIA_SIGNING_SECRET !== 'string' || env.MEDIA_SIGNING_SECRET.length < 32) {
    throw new RequestError(503, 'Private media storage is not configured.');
  }
  return crypto.subtle.importKey('raw', encoder.encode(env.MEDIA_SIGNING_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function signaturePayload(key, expiry) {
  return encoder.encode(JSON.stringify(['qnlbc-media-v1', key, expiry]));
}

async function uploadMedia(request, env, member, workerOrigin, headers, authMs) {
  if (member.profile.role !== 'admin' && member.profile.can_upload !== true) {
    throw new RequestError(403, 'Upload permission is required.');
  }
  await signingKey(env);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].toLowerCase();
  if (!/^(audio|video)\/[a-z0-9.+-]+$/.test(type) && type !== 'application/octet-stream') {
    throw new RequestError(415, 'Choose an audio or video file.');
  }
  const receiving = Date.now();
  // With a hash from the client, the body streams straight into R2, which checks it there. Reading
  // and hashing it here uses more CPU than the free plan allows for many recordings in a row.
  const length = Number(request.headers.get('Content-Length'));
  const claimed = new URL(request.url).searchParams.get('sha256') || '';
  const streamed = length > 0 && /^[a-f0-9]{64}$/.test(claimed);
  if (length > MAX_BYTES) throw new RequestError(413, 'Recording is too large.');
  const bytes = streamed ? request.body : await readBytes(request, MAX_BYTES, 'Recording');
  const size = streamed ? length : bytes.byteLength;
  const hashing = Date.now();
  const sha256 = streamed ? claimed : await digest(bytes);
  const key = 'worship_media/verified/' + sha256;
  let fileName;
  try { fileName = decodeURIComponent(request.headers.get('X-File-Name') || 'recording').slice(0, 255); }
  catch { throw new RequestError(400, 'The file name is invalid.'); }
  const storing = Date.now();
  const written = await env.PRIVATE_MEDIA_BUCKET.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: '*' },
    sha256,
    httpMetadata: { contentType: type },
    customMetadata: { sha256, uploadedBy: member.user.id, fileName },
  });
  const saved = written ?? await env.PRIVATE_MEDIA_BUCKET.head(key);
  if (!saved || saved.size !== size || saved.customMetadata?.sha256 !== sha256) {
    throw new RequestError(502, 'Recording verification failed. Please retry.');
  }
  headers.set('Access-Control-Expose-Headers', 'Server-Timing');
  headers.set('Server-Timing', `auth;dur=${authMs}, receive;dur=${hashing - receiving}, hash;dur=${storing - hashing}, storage;dur=${Date.now() - storing}`);
  return { success: true, url: workerOrigin + mediaPath(key), fileName, size,
    sha256, isCloudUrl: true, provider: 'cloudflare-r2' };
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || !size) return null;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end) || offset >= size || end < offset) return null;
  return { offset, length: end - offset + 1 };
}

async function readMedia(request, env, url, headers) {
  if (!['GET', 'HEAD'].includes(request.method)) throw new RequestError(405, 'Method not allowed.');
  const key = mediaKey(url.pathname);
  const expires = Number(url.searchParams.get('expires'));
  const signature = url.searchParams.get('sig') || '';
  const now = Math.floor(Date.now() / 1000);
  if (!key || !/^[a-f0-9]{64}$/.test(signature) || !Number.isSafeInteger(expires) || expires <= now || expires > now + PLAYBACK_SECONDS) {
    throw new RequestError(403, 'A valid playback link is required.');
  }
  const valid = await crypto.subtle.verify('HMAC', await signingKey(env),
    Uint8Array.from(signature.match(/../g), hex => parseInt(hex, 16)), signaturePayload(key, expires));
  if (!valid) throw new RequestError(403, 'A valid playback link is required.');

  let bucket = env.PRIVATE_MEDIA_BUCKET;
  let metadata = await bucket.head(key);
  if (!metadata && env.AUDIO_BUCKET) {
    bucket = env.AUDIO_BUCKET;
    metadata = await bucket.head(key);
  }
  if (!metadata) throw new RequestError(404, 'Recording unavailable.');
  const requestedRange = request.headers.get('Range');
  const range = requestedRange ? byteRange(requestedRange, metadata.size) : undefined;
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range');
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (requestedRange && !range) {
    headers.set('Content-Range', 'bytes */' + metadata.size);
    return new Response(null, { status: 416, headers });
  }
  const type = metadata.httpMetadata?.contentType || '';
  headers.set('Content-Type', /^(audio|video)\/[a-z0-9.+-]+$/i.test(type) ? type : 'application/octet-stream');
  headers.set('Content-Length', String(range ? range.length : metadata.size));
  if (range) headers.set('Content-Range', 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + metadata.size);
  if (request.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
  const object = await bucket.get(key, range ? { range } : undefined);
  if (!object) throw new RequestError(404, 'Recording unavailable.');
  return new Response(object.body, { status: range ? 206 : 200, headers });
}

const sharePrefix = async id => 'setlist_previews_v3/' + await digest(encoder.encode(id)) + '/';
const shareUrl = (key, workerOrigin) => workerOrigin + '/share/v3/' + key.slice('setlist_previews_v3/'.length);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

async function readPublicPreview(request, env, url, headers, workerOrigin) {
  if (!['GET', 'HEAD'].includes(request.method)) throw new RequestError(405, 'Method not allowed.');
  const match = SHARE_PATH.exec(url.pathname);
  if (!match) throw new RequestError(404, 'Preview not found.');
  if (!env.PRIVATE_MEDIA_BUCKET) throw new RequestError(503, 'Preview storage is unavailable.');
  const key = 'setlist_previews_v3/' + match[1] + '/' + match[2];
  const object = match[3] && request.method === 'GET' ? await env.PRIVATE_MEDIA_BUCKET.get(key) : await env.PRIVATE_MEDIA_BUCKET.head(key);
  const meta = object?.customMetadata;
  if (!meta || !UUID.test(meta.setlistId) || !Number.isFinite(Number(meta.expiresAt)) || Number(meta.expiresAt) <= Date.now()) {
    throw new RequestError(404, 'Preview not found.');
  }
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (match[3]) {
    headers.set('Content-Type', 'image/png');
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  }
  const preview = shareUrl(key, workerOrigin), image = preview + '/image.png';
  const appUrl = new URL(env.APP_URL || APP_URL);
  appUrl.search = ''; appUrl.hash = 'home'; appUrl.searchParams.set('setlist', meta.setlistId);
  const app = appUrl.href;
  const title = escapeHtml(meta.title);
  const description = 'QNLBC service preview. Sign in to view the setlist.';
  const nonce = crypto.randomUUID().replaceAll('-', '');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; script-src 'nonce-" + nonce + "'; base-uri 'none'; frame-ancestors 'none'");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · QNLBC</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="QNLBC"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${preview}"><meta property="og:image" content="${image}"><meta property="og:image:type" content="image/png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}"></head>
<body><h1>${title}</h1><p><a href="${app}">Open setlist in QNLBC</a></p><img src="${image}" alt="${title}" width="390"><script nonce="${nonce}">location.replace(${JSON.stringify(app)})</script></body></html>`;
  return new Response(request.method === 'HEAD' ? null : html, { headers });
}

async function managePreview(request, env, url, member, workerOrigin) {
  if (!env.PRIVATE_MEDIA_BUCKET) throw new RequestError(503, 'Preview storage is unavailable.');
  const id = url.searchParams.get('setlist');
  if (!id || !UUID.test(id)) throw new RequestError(400, 'Save this setlist before sharing it.');
  const prefix = await sharePrefix(id);
  const bucket = env.PRIVATE_MEDIA_BUCKET;
  const mayManage = meta => meta && meta.setlistId === id &&
    (meta.creatorId === member.user.id || member.profile.role === 'admin');
  if (request.method === 'DELETE') {
    const token = url.searchParams.get('preview') || '';
    if (!/^[a-f0-9]{32}$/.test(token)) throw new RequestError(400, 'Invalid preview link.');
    const key = prefix + token;
    const object = await bucket.head(key);
    if (!mayManage(object?.customMetadata)) throw new RequestError(404, 'Preview not found.');
    await bucket.delete(key);
    return { revoked: true };
  }
  if (request.method === 'GET') {
    const previews = [];
    let cursor;
    do {
      const page = await bucket.list({ prefix, cursor, include: ['customMetadata'] });
      for (const object of page.objects) {
        const meta = object.customMetadata;
        if (mayManage(meta) && Number(meta.expiresAt) > Date.now()) previews.push({ url: shareUrl(object.key, workerOrigin), expiresAt: Number(meta.expiresAt) });
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return { previews: previews.sort((a, b) => b.expiresAt - a.expiresAt) };
  }
  // Publish only when the caller can read the saved setlist under its RLS.
  const result = await fetch(member.supabase + '/rest/v1/setlists?id=eq.' + id + '&deleted_at=is.null&select=id,type,service_date',
    { headers: member.headers, signal: AbortSignal.timeout(15000) });
  if (!result.ok) throw new RequestError(403, 'This setlist is unavailable.');
  const [setlist] = await result.json();
  if (setlist?.id !== id) throw new RequestError(404, 'This setlist is unavailable.');
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'image/png') throw new RequestError(415, 'A PNG setlist card is required.');
  const bytes = await readBytes(request, PREVIEW_LIMIT, 'Preview image');
  if (bytes.byteLength < 24 || !PNG_HEADER.every((byte, index) => bytes[index] === byte)) throw new RequestError(415, 'Invalid PNG image.');
  const view = new DataView(bytes.buffer), width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width > 4096 || height > 8192) throw new RequestError(400, 'Invalid preview dimensions.');
  const expiresAt = Date.now() + PREVIEW_MS;
  const key = prefix + crypto.randomUUID().replaceAll('-', '');
  const label = { sunday: 'Sunday Service', prayer_meeting: 'Midweek Prayer Meeting', fellowship: 'Fellowship', event: 'Special Event' }[setlist.type] || 'Church Service';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(setlist.service_date) ? ' · ' + setlist.service_date : '';
  const object = await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: '*' },
    httpMetadata: { contentType: 'image/png' },
    customMetadata: { creatorId: member.user.id, setlistId: id, title: label + date, expiresAt: String(expiresAt) },
  });
  if (!object || object.size !== bytes.byteLength) throw new RequestError(502, 'Preview could not be verified.');
  return { url: shareUrl(key, workerOrigin), expiresAt };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), { pathname } = url;
    const headers = responseHeaders(request, env);
    const origin = request.headers.get('Origin');
    try {
      const workerOrigin = new URL(env.MEDIA_WORKER_ORIGIN || WORKER_ORIGIN).origin;
      if (workerOrigin !== WORKER_ORIGIN && (!env.SUPABASE_URL || !env.APP_URL)) {
        throw new RequestError(503, 'Media service environment is incomplete.');
      }
      // Social crawlers can request public cards independently of app CORS.
      if (pathname.startsWith('/share/')) return await readPublicPreview(request, env, url, headers, workerOrigin);
      if (origin && !allowedOrigin(origin, env)) throw new RequestError(403, 'Origin not allowed.');
      if (request.method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, DELETE, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range, X-File-Name');
        headers.set('Access-Control-Max-Age', '600');
        return new Response(null, { status: 204, headers });
      }
      if (pathname.startsWith('/media/')) return await readMedia(request, env, url, headers);
      if (pathname === '/api/upload-media') throw new RequestError(426, 'Update QNLBC to upload private recordings.');
      const upload = pathname === '/api/upload-private-media' && request.method === 'POST';
      const grant = pathname === '/api/media-access' && request.method === 'POST';
      const preview = pathname === '/api/share-setlist' && ['GET', 'POST', 'DELETE'].includes(request.method);
      if (!upload && !grant && !preview) throw new RequestError(404, 'Not found.');
      const authStarted = Date.now();
      const member = await requireMember(request, env);
      if (upload) return Response.json(await uploadMedia(request, env, member, workerOrigin, headers, Date.now() - authStarted), { headers });
      if (preview) return Response.json(await managePreview(request, env, url, member, workerOrigin), { headers });
      const key = mediaKey('/media/' + (url.searchParams.get('key') || '').split('/').map(encodeURIComponent).join('/'));
      if (!key) throw new RequestError(400, 'Invalid recording.');
      const expiresAt = Math.floor(Date.now() / 1000) + PLAYBACK_SECONDS;
      const signature = toHex(await crypto.subtle.sign('HMAC', await signingKey(env), signaturePayload(key, expiresAt)));
      return Response.json({ url: workerOrigin + mediaPath(key) + '?expires=' + expiresAt + '&sig=' + signature, expiresAt }, { headers });
    } catch (error) {
      headers.delete('Content-Length');
      headers.delete('Content-Range');
      headers.delete('Content-Type');
      const status = error instanceof RequestError ? error.status : 503;
      return Response.json({ error: error instanceof RequestError ? error.message : 'Media service unavailable. Please retry.' }, { status, headers });
    }
  },
};
