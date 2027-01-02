import type { Song } from '../types';

/** True until someone saves lyrics for the song; blank lines and spaces do not count. */
export function isMissingLyrics(song: Pick<Song, 'lyrics'>): boolean {
  return !song.lyrics?.trim();
}
