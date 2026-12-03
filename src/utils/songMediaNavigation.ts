import type { Song, SongAttachment } from '../types';
import { directMediaKind } from './mediaUtils.ts';

export interface SongNavigationRequest { songId: string; timestamp: number; mediaUrl?: string; repair?: import('./setlistDraft').SongRepair }
export interface SongPlaybackMedia { id: string; name: string; url: string; type: SongAttachment['type'] }

/** Open the scheduled link in the existing library player without changing the song record. */
export function scheduledSongMedia(song: Song, mediaUrl: string): SongPlaybackMedia {
  const url = mediaUrl.trim();
  const attachment = song.attachments?.find(item => (item.urlOrData || item.url)?.trim() === url);
  const inferred = directMediaKind(url) ?? 'link';
  return { id: attachment?.id || `schedule-media-${song.id}`, name: attachment?.name || `Minus-one · ${song.title}`, url, type: attachment?.type && attachment.type !== 'link' ? attachment.type : inferred };
}
