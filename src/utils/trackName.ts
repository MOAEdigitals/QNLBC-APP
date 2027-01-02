import type { SongAttachment } from '../types';

const cleanPart = (value: string) => value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();

const AUDIO_EXTENSION = /\.(mp3|m4a|aac|wav|wma|ogg|flac|opus)$/i;
const KIND_WORDS = /\b(?:(?:minus|plus)[\s_-]*one(?:[\s_-]*track)?|m-1a?|mixed[\s_-]*down|web[\s_-]*track(?:[\s_-]*link)?|mp3[\s_-]*attachment|audio(?:\/video)?[\s_-]*track|accompaniment(?:[\s_-]*track)?|stereo[\s_-]*track|demonstration)\b/gi;
const plain = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The artist or source part of a track's name (Marius, Jan 2): never the song title, "minus one" or "plus one",
 * because the download name already has them. Empty when the name says nothing else.
 */
export function trackSource(songTitle: string, name: string) {
  const original = cleanPart(name.replace(AUDIO_EXTENSION, ''));
  let source = cleanPart(original.replace(KIND_WORDS, ' ')).replace(/^[\s,.;_–-]+|[\s,;_–-]+$/g, '');
  const title = plain(songTitle);
  // Drop the song title from the front, ignoring case and punctuation.
  for (let end = source.length; title && end > 0; end--) {
    if (plain(source.slice(0, end)) === title && !/^[a-z0-9]/i.test(source.slice(end))) {
      source = source.slice(end).replace(/^[^\p{L}\p{N}(]+/u, '');
      break;
    }
  }
  return source;
}

/** What to tap in a list of one kind of track: the artist, or "Minus One" / "Plus One" (numbered when several) without one. */
export function trackLabels(songTitle: string, tracks: Pick<SongAttachment, 'name' | 'category'>[]) {
  const sources = tracks.map(track => trackSource(songTitle, track.name || ''));
  const unnamed = sources.filter(source => !source).length;
  let number = 0;
  return sources.map((source, index) => source
    || `${tracks[index].category === 'plus_one' ? 'Plus One' : 'Minus One'}${unnamed > 1 ? ` ${++number}` : ''}`);
}

/** Saved file name (Marius, Dec 14): "Song title - Minus One - Source", where Source is the track's artist (e.g. Ministers Hub). */
export function trackDownloadName(songTitle: string, attachment: Pick<SongAttachment, 'name' | 'category'>) {
  const title = cleanPart(songTitle || '');
  const kind = attachment.category === 'plus_one' ? 'Plus One' : 'Minus One';
  return [title, kind, trackSource(title, attachment.name || '')].filter(Boolean).join(' - ').slice(0, 150) || 'QNLBC track';
}
