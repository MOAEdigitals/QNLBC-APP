import { supabase } from '../supabase';
import { resolveMediaUrl } from '../utils/mediaUtils';
import { recordTrackUploadTiming } from './diagnostics';

const DEFAULT_MEDIA_WORKER_ORIGIN = 'https://qnlbc-media.aigems2026.workers.dev';
export const MEDIA_WORKER_ORIGIN = new URL(import.meta.env.VITE_MEDIA_WORKER_ORIGIN || DEFAULT_MEDIA_WORKER_ORIGIN).origin;
export const R2_UPLOAD_ENDPOINT = MEDIA_WORKER_ORIGIN + '/api/upload-private-media';
const LEGACY_R2_ORIGIN = 'https://pub-aaa45e93104541548f563b3496acae00.r2.dev';
const MEDIA_KEY = /^worship_media\/(?:verified\/[a-f0-9]{64}|[^/\\\u0000-\u001f\u007f]{1,255})$/u;

export function isManagedMediaUrl(raw?: string): boolean {
  try {
    const { origin, pathname } = new URL(raw?.trim() || '');
    const managedOrigin = origin === MEDIA_WORKER_ORIGIN || origin === DEFAULT_MEDIA_WORKER_ORIGIN;
    return origin === LEGACY_R2_ORIGIN || (managedOrigin && pathname.startsWith('/media/'));
  } catch {
    return false;
  }
}

function managedMediaKey(raw: string): string {
  const url = new URL(raw.trim());
  const path = url.origin === LEGACY_R2_ORIGIN ? url.pathname.slice(1) : url.pathname.slice('/media/'.length);
  const key = path.split('/').map(decodeURIComponent).join('/');
  if (!MEDIA_KEY.test(key) || key === 'worship_media/.' || key === 'worship_media/..') throw new Error('This recording reference is unavailable.');
  return key;
}

function managedPath(key: string): string {
  return '/media/' + key.split('/').map(encodeURIComponent).join('/');
}

export function verifiedMediaHash(raw?: string): string | undefined {
  if (!raw || !isManagedMediaUrl(raw)) return;
  try { return /^worship_media\/verified\/([a-f0-9]{64})$/.exec(managedMediaKey(raw))?.[1]; }
  catch { return; }
}

export async function mediaHash(blob: Blob): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function mediaWorkerRequest(path: string, init: RequestInit = {}, onRequestStart?: () => void): Promise<Response> {
  init.signal?.throwIfAborted();
  const { data, error } = await supabase.auth.getSession();
  init.signal?.throwIfAborted();
  if (error || !data.session) throw new Error('Please sign in again.');
  const url = new URL(path, MEDIA_WORKER_ORIGIN);
  if (url.origin !== MEDIA_WORKER_ORIGIN) throw new Error('Unexpected media request.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + data.session.access_token);
  onRequestStart?.();
  return fetch(url, { ...init, headers, redirect: 'error', signal: init.signal ?? AbortSignal.timeout(20000) });
}

/** Resolve a stored reference for playback or download. Never persist the returned playback grant. */
export async function getMediaPlaybackUrl(raw?: string): Promise<string> {
  if (!raw || !isManagedMediaUrl(raw)) return resolveMediaUrl(raw);
  const key = managedMediaKey(raw);
  const response = await mediaWorkerRequest('/api/media-access?key=' + encodeURIComponent(key), { method: 'POST' });
  const result = await response.json();
  // The previous production Worker returns this response before the playback route is deployed.
  if (MEDIA_WORKER_ORIGIN === DEFAULT_MEDIA_WORKER_ORIGIN && response.status === 404 &&
    result.error === 'Not found.' && new URL(raw.trim()).origin === LEGACY_R2_ORIGIN) {
    return LEGACY_R2_ORIGIN + managedPath(key).slice('/media'.length);
  }
  if (!response.ok) throw new Error(result.error || 'Could not authorize recording playback.');
  const url = new URL(result.url);
  if (url.origin !== MEDIA_WORKER_ORIGIN || url.pathname !== managedPath(key) || url.username || url.password || url.hash
    || !/^[a-f0-9]{64}$/.test(url.searchParams.get('sig') || '')
    || !Number.isSafeInteger(result.expiresAt) || result.expiresAt <= Date.now() / 1000
    || String(result.expiresAt) !== url.searchParams.get('expires')) {
    throw new Error('The recording playback link could not be verified.');
  }
  return url.href;
}

export type RecordingUploadPhase = 'preparing' | 'authorizing' | 'uploading' | 'verifying';

export interface RecordingUploadOptions {
  signal?: AbortSignal;
  onPhase?: (phase: RecordingUploadPhase) => void;
}

export async function uploadVerifiedR2(blob: Blob, fileName: string, options: RecordingUploadOptions = {}) {
  if (!blob.size) throw new Error('The recording is empty.');
  if (blob.size > 50 * 1024 * 1024) throw new Error('Maximum file size is 50 MB.');
  options.signal?.throwIfAborted();
  const request = new AbortController();
  const cancel = () => request.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => request.abort(new DOMException('Upload timed out. Please try again.', 'TimeoutError')), 180000);
  const started = performance.now();
  let requestStarted: number | undefined;
  let requestFinished: number | undefined;
  let serverTiming: string | undefined;
  let verified = false;

  try {
    options.onPhase?.('authorizing');
    const hash = await mediaHash(blob);
    request.signal.throwIfAborted();
    // The hash lets the Worker stream the recording into storage, which verifies it.
    const response = await mediaWorkerRequest(R2_UPLOAD_ENDPOINT + '?sha256=' + hash, {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(fileName) },
      body: blob, signal: request.signal,
    }, () => {
      requestStarted = performance.now();
      options.onPhase?.('uploading');
    }).then(response => {
      requestFinished = performance.now();
      const timing = response.headers.get('Server-Timing') ?? '';
      if (/^auth;dur=\d+, receive;dur=\d+, hash;dur=\d+, storage;dur=\d+$/.test(timing)) serverTiming = timing;
      return response;
    });
    request.signal.throwIfAborted();
    options.onPhase?.('verifying');
    const result = await response.json();
    request.signal.throwIfAborted();
    if (response.status === 404 && result.error === 'Not found.') {
      throw new Error('File uploads are unavailable until private media storage is enabled. You can still attach an existing link.');
    }
    if (!response.ok) throw new Error(result.error || 'Recording upload failed.');
    if (!result.success || result.sha256 !== hash || result.size !== blob.size ||
      result.url !== MEDIA_WORKER_ORIGIN + '/media/worship_media/verified/' + hash) {
      throw new Error('Recording upload could not be verified.');
    }
    verified = true;
    return result as { url: string; fileName: string; size: number; sha256: string; isCloudUrl: true; provider: string };
  } finally {
    const finished = performance.now();
    recordTrackUploadTiming({
      bytes: blob.size,
      authorizationMs: requestStarted === undefined ? null : Math.round(requestStarted - started),
      requestMs: requestStarted === undefined ? null : Math.round((requestFinished ?? finished) - requestStarted),
      totalMs: Math.round(finished - started),
      outcome: verified ? 'saved' : options.signal?.aborted ? 'canceled' : 'failed',
      serverTiming,
    });
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', cancel);
    request.abort();
  }
}

// Used before migration changes a database reference, not for every normal upload.
export async function verifyR2Playback(url: string, expectedHash: string) {
  if (verifiedMediaHash(url) !== expectedHash) throw new Error('Unexpected recording URL.');
  const playbackUrl = await getMediaPlaybackUrl(url);
  const response = await fetch(playbackUrl, { signal: AbortSignal.timeout(180000) });
  if (!response.ok || await mediaHash(await response.blob()) !== expectedHash) {
    throw new Error('Downloaded recording does not match the original.');
  }
}
