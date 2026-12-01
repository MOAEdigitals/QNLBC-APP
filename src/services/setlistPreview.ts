import { MEDIA_WORKER_ORIGIN, mediaWorkerRequest } from './r2Media';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREVIEW_PATH = /^\/share\/v3\/[a-f0-9]{64}\/([a-f0-9]{32})$/;

export interface PublishedSetlistPreview {
  url: string;
  expiresAt: number;
}

function previewToken(raw: string): string {
  try {
    const url = new URL(raw);
    const token = PREVIEW_PATH.exec(url.pathname)?.[1];
    if (url.origin === MEDIA_WORKER_ORIGIN && !url.search && !url.hash && !url.username && !url.password && token) return token;
  } catch { /* Invalid links never reach the Worker. */ }
  throw new Error('The preview link could not be verified.');
}

function readPreview(value: PublishedSetlistPreview): PublishedSetlistPreview {
  previewToken(value.url);
  if (!Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now()) throw new Error('The preview expiration could not be verified.');
  return { url: value.url, expiresAt: value.expiresAt };
}

async function requestPreview(setlistId: string, init: RequestInit, preview?: string) {
  if (!ID.test(setlistId)) throw new Error('Save this setlist before sharing it.');
  const query = new URLSearchParams({ setlist: setlistId });
  if (preview) query.set('preview', previewToken(preview));
  const response = await mediaWorkerRequest('/api/share-setlist?' + query, { ...init, signal: AbortSignal.timeout(60000) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not manage the preview link.');
  return result;
}

export async function createSetlistPreview(id: string, image: File): Promise<PublishedSetlistPreview> {
  if (image.type !== 'image/png' || !image.size || image.size > 3 * 1024 * 1024) throw new Error('The setlist preview image is unavailable or too large.');
  const result = await requestPreview(id, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: image });
  return readPreview(result);
}

export async function listSetlistPreviews(id: string): Promise<PublishedSetlistPreview[]> {
  const result = await requestPreview(id, { method: 'GET' });
  if (!Array.isArray(result.previews)) throw new Error('The active preview links could not be verified.');
  return result.previews.map(readPreview);
}

export async function revokeSetlistPreview(id: string, url: string): Promise<void> {
  const result = await requestPreview(id, { method: 'DELETE' }, url);
  if (result.revoked !== true) throw new Error('Preview revocation could not be confirmed.');
}
