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
const origin = 'https://moaedigitals.github.io';
const port = 17833;
const maxBytes = 64 * 1024 * 1024;
const bundledDownloader = fileURLToPath(new URL('./yt-dlp.exe', import.meta.url));
const downloader = process.platform === 'win32'
  && await access(bundledDownloader).then(() => true, () => false) ? bundledDownloader : 'yt-dlp';
let converting = false;

async function serve(request, response) {
  const fail = (status, message) => response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
  if (request.headers.host !== `127.0.0.1:${port}` || request.headers.origin !== origin) return fail(403, 'Open the QNLBC web app to use this helper.');
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Cache-Control', 'no-store');
  if (request.url !== '/mp3') return fail(404, 'Unknown download route.');
  if (request.method === 'OPTIONS') {
    return response.writeHead(204, {
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    }).end();
  }
  if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') return fail(405, 'Use the Download MP3 action.');
  if (request.headers['content-length'] === undefined || Number(request.headers['content-length']) > 128) return fail(400, 'Invalid download request.');

  let id;
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    id = JSON.parse(Buffer.concat(chunks).toString())?.id;
  } catch {
    return fail(400, 'Invalid download request.');
  }
  if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return fail(400, 'Invalid YouTube video ID.');
  if (converting) return fail(429, 'Another track is converting. Try again when it finishes.');
  converting = true;

  const controller = new AbortController();
  response.on('close', () => controller.abort());
  let folder;
  try {
    folder = await mkdtemp(join(tmpdir(), 'qnlbc-mp3-'));
    await run(downloader, [
      '--ignore-config', '--no-plugin-dirs', '--js-runtimes', `node:${process.execPath}`,
      '--no-playlist', '--no-progress', '--socket-timeout', '20',
      '--max-filesize', '64M', '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3',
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
        ? 'Install yt-dlp and FFmpeg on this laptop and make sure they are on PATH.'
        : 'The video could not be converted. Check that it is available and your yt-dlp and FFmpeg are up to date.');
    }
  } finally {
    if (folder) await rm(folder, { recursive: true, force: true }).catch(console.error);
    converting = false;
  }
}

createServer({ requestTimeout: 15_000 }, (request, response) => {
  void serve(request, response).catch(() => response.destroy());
}).listen(port, '127.0.0.1', () => console.log('QNLBC MP3 helper is ready. Keep this window open and use Download MP3 in Songs.'));
