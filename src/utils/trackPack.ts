import type { AttachmentCategory, SongAttachment } from '../types';

/** One recording in a track pack. `songId` is empty when the song is not in the library yet. */
export interface PackTrack {
  file: string;
  songId: string;
  title: string;
  category: AttachmentCategory;
  /** Artist or source only; empty when unknown. */
  name: string;
  seconds: number;
  sha256: string;
}

export interface PackSong { songId: string; title: string; tracks: PackTrack[] }

const LOCAL_FILE = 0x04034b50;
const text = new TextDecoder();

/** Reads a ZIP whose files are stored without compression, without loading the recordings into memory. */
export async function readStoredZip(zip: Blob): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  let at = 0;
  while (at + 30 <= zip.size) {
    const head = new DataView(await zip.slice(at, at + 30).arrayBuffer());
    if (head.getUint32(0, true) !== LOCAL_FILE) break;
    const size = head.getUint32(18, true);
    if (head.getUint16(8, true) !== 0 || head.getUint16(6, true) & 8 || size !== head.getUint32(22, true)) throw new Error('This ZIP was changed or packed again. Choose the original file.');
    const nameLength = head.getUint16(26, true);
    const start = at + 30 + nameLength + head.getUint16(28, true);
    if (start + size > zip.size) throw new Error('This file is incomplete. Download it again.');
    files.set(text.decode(await zip.slice(at + 30, at + 30 + nameLength).arrayBuffer()), zip.slice(start, start + size));
    at = start + size;
  }
  return files;
}

export async function readTrackPack(zip: Blob): Promise<{ songs: PackSong[]; files: Map<string, Blob> }> {
  const files = await readStoredZip(zip);
  const manifest = files.get('tracks.json');
  if (!manifest) throw new Error('This is not a QNLBC track pack.');
  const { format, tracks } = JSON.parse(await manifest.text()) as { format?: string; tracks?: PackTrack[] };
  if (format !== 'qnlbc-track-pack-1' || !Array.isArray(tracks)) throw new Error('This is not a QNLBC track pack.');
  const songs = new Map<string, PackSong>();
  for (const track of tracks) {
    if (!files.has(track.file) || !['plus_one', 'minus_one'].includes(track.category) || !/^[a-f0-9]{64}$/.test(track.sha256)) throw new Error(`Track pack problem: ${track.title}`);
    const key = track.songId || titleKey(track.title);
    const song = songs.get(key) ?? { songId: track.songId, title: track.title, tracks: [] };
    song.tracks.push(track);
    songs.set(key, song);
  }
  return { songs: [...songs.values()], files };
}

export const titleKey = (title: string) => title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Each song keeps one plus one and one minus one. A recording is added only where that kind is still missing,
 * so the same track is never added twice and nothing already attached is replaced.
 */
export function missingTracks(attachments: SongAttachment[], tracks: PackTrack[]): PackTrack[] {
  const filled = new Set(attachments.filter(item => item.type === 'audio').map(item => item.category));
  return tracks.filter(track => {
    if (filled.has(track.category)) return false;
    filled.add(track.category);
    return true;
  });
}
