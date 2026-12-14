import { getMediaPlaybackUrl, isManagedMediaUrl } from './r2Media';
import { getAudioFromStorage } from '../utils/audioStorage';
import { directMediaKind, localRecordingId, resolveMediaUrl } from '../utils/mediaUtils';
import type { SongAttachment } from '../types';

const extensions: Record<string, string> = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm',
  'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/opus': 'opus',
};

/** True for an uploaded or direct audio file (not a YouTube or web-page link). */
export function isDownloadableAudio(attachment: SongAttachment) {
  const source = (attachment.urlOrData || attachment.url || '').trim();
  if (!source) return false;
  const kind = directMediaKind(source);
  if (kind === 'video' || attachment.type === 'video' || attachment.type === 'image' || attachment.type === 'text') return false;
  return attachment.type === 'audio' || kind === 'audio' || isManagedMediaUrl(source) || Boolean(localRecordingId(source));
}

function extensionFor(type: string, source: string) {
  const fromType = extensions[type.split(';')[0].trim().toLowerCase()];
  if (fromType) return fromType;
  try { return /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i.exec(new URL(source).pathname)?.[1].toLowerCase() || 'mp3'; }
  catch { return 'mp3'; }
}

/** Fetch the attachment's audio into a local blob so the browser saves it instead of opening a player tab. */
export async function downloadAttachmentAudio(attachment: SongAttachment, signal: AbortSignal, downloadName?: string) {
  const raw = (attachment.urlOrData || attachment.url || '').trim();
  const localId = localRecordingId(raw);
  const stored = localId ? await getAudioFromStorage(localId) : raw;
  if (!stored) throw new Error('This track is only saved on the device that uploaded it.');
  const source = isManagedMediaUrl(stored) ? await getMediaPlaybackUrl(stored) : resolveMediaUrl(stored);
  signal.throwIfAborted();
  let response: Response;
  try {
    response = await fetch(source, { credentials: 'omit', signal });
  } catch (error) {
    signal.throwIfAborted();
    throw error instanceof Error && error.name === 'AbortError' ? error : new Error('The track could not be reached. Check your connection and try again.');
  }
  if (!response.ok) throw new Error('The track could not be downloaded right now. Please try again.');
  const file = await response.blob();
  if (!file.size) throw new Error('The track was empty.');
  signal.throwIfAborted();
  const base = (downloadName || attachment.name).replace(/\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'QNLBC track';
  return { href: URL.createObjectURL(file), filename: `${base}.${extensionFor(file.type || response.headers.get('Content-Type') || '', source)}` };
}

