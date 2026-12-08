import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { access, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const hosted = process.env.QNLBC_MP3_HOSTED === '1';
const origin = new URL(process.env.QNLBC_APP_ORIGIN || 'https://moaedigitals.github.io').origin;
const port = Number(process.env.PORT || 17833);
const authOrigin = hosted ? new URL(process.env.SUPABASE_URL).origin : '';
const authKey = process.env.SUPABASE_PUBLISHABLE_KEY;
if (hosted && (!authOrigin.startsWith('https://') || !authKey)) throw new Error('Configure production Supabase authentication.');
const maxBytes = 64 * 1024 * 1024;
const bundledDownloader = fileURLToPath(new URL('./yt-dlp.exe', import.meta.url));
const downloader = process.platform === 'win32'
  && await access(bundledDownloader).then(() => true, () => false) ? bundledDownloader : 'yt-dlp';
let converting = false;
const attempts = new Map();

async function authenticate(authorization) {
  if (!authorization?.startsWith('Bearer ')) return null;
  const options = { headers: { authorization, apikey: authKey }, signal: AbortSignal.timeout(8_000), redirect: 'error' };
  const user = await fetch(authOrigin + '/auth/v1/user', options);
  if (user.status === 401 || user.status === 403) return null;
  if (!user.ok) throw new Error('Account check failed.');
  const { id } = await user.json();
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const profile = await fetch(authOrigin + '/rest/v1/profiles?select=active&id=eq.' + id, options);
  if (!profile.ok) throw new Error('Profile check failed.');
  const [member] = await profile.json();
  return member?.active === true ? id : null;
}

async function serve(request, response) {
  const fail = (status, message) => response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
  if (hosted && request.method === 'GET' && request.url === '/health') return response.writeHead(204).end();
  if ((!hosted && request.headers.host !== `127.0.0.1:${port}`) || request.headers.origin !== origin) {
    return fail(403, 'Open the QNLBC web app to use the MP3 converter.');
  }
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Cache-Control', 'no-store');
  if (request.url !== '/mp3') return fail(404, 'Unknown download route.');
  if (request.method === 'OPTIONS') {
    return response.writeHead(204, {
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': hosted ? 'Content-Type, Authorization' : 'Content-Type',
      ...(!hosted && { 'Access-Control-Allow-Private-Network': 'true' }),
    }).end();
  }
  if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') return fail(405, 'Use the Download MP3 action.');
  if (Number(request.headers['content-length']) > 128) return fail(400, 'Invalid download request.');

  let id;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 128) return fail(400, 'Invalid download request.');
      chunks.push(chunk);
    }
    id = JSON.parse(Buffer.concat(chunks).toString())?.id;
  } catch {
    return fail(400, 'Invalid download request.');
  }
  if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return fail(400, 'Invalid YouTube video ID.');
  if (converting) return fail(429, 'Another track is converting. Try again when it finishes.');
  if (hosted) {
    let userId;
    try { userId = await authenticate(request.headers.authorization); }
    catch { return fail(503, 'Could not verify the account. Please try again.'); }
    if (!userId) return fail(401, 'Sign in with an active QNLBC account to download MP3s.');
    if (converting) return fail(429, 'Another track is converting. Try again when it finishes.');
    const now = Date.now();
    for (const [key, expiry] of attempts) if (expiry <= now) attempts.delete(key);
    if (attempts.has(userId)) return fail(429, 'Please wait 30 seconds between conversions.');
    attempts.set(userId, now + 30_000);
    if (response.destroyed) return;
  }
  converting = true;

  const controller = new AbortController();
  response.on('close', () => controller.abort());
  let folder;
  try {
    folder = await mkdtemp(join(tmpdir(), 'qnlbc-mp3-'));
    await run(downloader, [
      '--ignore-config', '--no-plugin-dirs', '--js-runtimes', `node:${process.execPath}`,
      '--no-playlist', '--no-progress', '--socket-timeout', '20',
      '--max-filesize', '64M', '--match-filters', '!is_live & duration <= 1800',
      '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3',
      '-o', join(folder, 'track.%(ext)s'), '--', `https://www.youtube.com/watch?v=${id}`,
    ], { signal: controller.signal, timeout: 300_000, windowsHide: true });
    const path = join(folder, 'track.mp3');
    const { size } = await stat(path);
    if (!size || size > maxBytes) return fail(422, 'The converted MP3 was empty or exceeded 64 MB.');
    response.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': size });
    await pipeline(createReadStream(path), response);
  } catch (error) {
    if (!response.headersSent && !response.destroyed) {
      fail(422, error.code === 'ENOENT'
        ? hosted ? 'The MP3 converter is temporarily unavailable.' : 'Use an accessible video up to 30 minutes and check that FFmpeg is installed.'
        : 'The video could not be converted. Try an available video under 30 minutes.');
    }
  } finally {
    if (folder) await rm(folder, { recursive: true, force: true }).catch(console.error);
    converting = false;
  }
}

createServer({ requestTimeout: 15_000 }, (request, response) => {
  void serve(request, response).catch(() => response.destroy());
}).listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(hosted ? 'QNLBC MP3 converter is ready.' : 'QNLBC MP3 helper is ready. Keep this window open and use Download MP3 in Songs.');
});
