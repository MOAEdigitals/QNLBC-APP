import type { ChoirEntry, Setlist, Song, SpecialNumberEntry } from '../types';
import { setlistReadiness } from './setlistDraft.ts';
import { songResolver } from './linkedSongs.ts';

export type ChecklistAction =
  | { kind: 'setlists' }
  | { kind: 'setlist'; id: string; songs?: string[] }
  | { kind: 'song-numbers' }
  | { kind: 'song-number'; id: string; edit?: boolean }
  | { kind: 'song-number-new'; date: string }
  | { kind: 'choir'; date?: string }
  | { kind: 'choir-entry'; id: string }
  | { kind: 'outlines' }
  | { kind: 'bible' };
export interface ChecklistItem { id: string; label: string; detail: string; action: ChecklistAction }

const listNames = (names: string[], max = 3) => names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`;

/**
 * What is still missing for a Sunday, checked from the data (nothing to tick by hand).
 * Only unfinished items are returned; an empty list means all set.
 */
export function sundayChecklist(input: {
  sunday: string;
  setlist?: Setlist;
  songs: Song[];
  specialNumbers?: SpecialNumberEntry[] | null; // null: not loaded, so skip these checks
  choir?: ChoirEntry[] | null;                   // null: not loaded
  hasOutline?: boolean | null;                 // null: not loaded
  readBibleToday: boolean;
  readingHint?: string;
}): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const { sunday, setlist, songs } = input;
  if (!setlist) items.push({ id: 'setlist', label: 'Make the setlist', detail: 'No setlist for this Sunday yet', action: { kind: 'setlists' } });
  else {
    const missing = [...new Set(setlistReadiness(setlist, songs).filter(issue => issue.detail === 'Minus One missing').map(issue => issue.label))];
    if (missing.length) items.push({ id: 'minus-one', label: `Add a Minus One for ${missing.length} song${missing.length === 1 ? '' : 's'}`, detail: listNames(missing), action: { kind: 'setlist', id: setlist.id, songs: missing } });
  }
  if (input.specialNumbers) {
    const resolve = songResolver(songs);
    const numbers = input.specialNumbers.filter(entry => (entry.scheduledDate || entry.scheduled_date) === sunday && entry.status !== 'cancelled');
    // Ask who is singing and what, then add the song and lyrics or pick it from the list (Marius, Dec 14).
    // These open the Song Numbers tab, not the editor; the entry to fix scrolls into view and flashes (Marius, Dec 15).
    if (!numbers.length) items.push({ id: 'special-number', label: 'Add the special number song & lyrics', detail: 'Ask what will be sung, then add the lyrics or pick from the list', action: { kind: 'song-numbers' } });
    for (const entry of numbers) {
      const mode = entry.lyricsMode || entry.lyrics_mode;
      const song = resolve(entry.songId || entry.song_id, entry.songTitle || entry.song_title);
      const lyrics = mode && mode !== 'live' ? entry.lyricsSnapshot ?? entry.lyrics_snapshot ?? entry.lyrics : song?.lyrics ?? entry.lyrics;
      const title = entry.songTitle || entry.song_title;
      const who = entry.performerName || entry.performer_name || 'Special number';
      if (!title?.trim()) items.push({ id: `sn-song-${entry.id}`, label: 'Add the special number song & lyrics', detail: `Ask ${who} what they will sing`, action: { kind: 'song-number', id: entry.id } });
      else if (!lyrics?.trim()) items.push({ id: `sn-lyrics-${entry.id}`, label: 'Add the special number lyrics', detail: `${who} · ${title}`, action: { kind: 'song-number', id: entry.id } });
    }
  }
  if (input.choir) {
    const resolve = songResolver(songs);
    const entries = input.choir.filter(entry => (entry.date || entry.service_date) === sunday);
    if (!entries.length) items.push({ id: 'choir', label: 'Add the choir song', detail: 'No choir song for this Sunday yet', action: { kind: 'choir', date: sunday } });
    for (const entry of entries) {
      const mode = entry.lyricsMode || entry.lyrics_mode;
      const song = resolve(entry.songId || entry.song_id, entry.songTitle || entry.song_title);
      const lyrics = mode && mode !== 'live' ? entry.lyricsSnapshot ?? entry.lyrics_snapshot ?? entry.lyrics : song?.lyrics ?? entry.lyrics;
      if (!lyrics?.trim()) items.push({ id: `choir-lyrics-${entry.id}`, label: 'Add the choir lyrics', detail: entry.songTitle || entry.song_title || 'Choir song', action: { kind: 'choir-entry', id: entry.id } });
    }
  }
  if (input.hasOutline === false) items.push({ id: 'outline', label: 'Save the sermon outline', detail: 'No outline for this Sunday yet', action: { kind: 'outlines' } });
  if (!input.readBibleToday) items.push({ id: 'bible', label: 'Read your Bible today', detail: input.readingHint || 'Open the Bible', action: { kind: 'bible' } });
  return items;
}

/** Device record of the last day the person opened a Bible chapter (Manila date). */
export const bibleReadKey = (userId: string) => `qnlbc-bible-read:${userId}`;

/** Device record of the days (Manila dates) the person read the Bible, newest last. */
export const bibleDaysKey = (userId: string) => `qnlbc-bible-days:${userId}`;

/** Days in a row with Bible reading, ending today (or yesterday, so the streak holds until today's reading). */
export function bibleStreak(days: string[], today: string): number {
  const read = new Set(days);
  const step = (date: string) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  let day = read.has(today) ? today : step(today);
  let count = 0;
  while (read.has(day)) { count += 1; day = step(day); }
  return count;
}

/** Device record of the verses (BOOK.CHAPTER.VERSE keys) the person has read in the reader, each kept once. */
export const bibleVersesReadKey = (userId: string) => `qnlbc-bible-verses-read:${userId}`;

/**
 * How long a verse must be read before it counts (Marius, Dec 15): about 4 words a second, so a 20-word verse takes
 * about 5 seconds and a 50-word verse about 12. Never less than 2 seconds.
 */
export function verseReadingMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2000, Math.round(words / 4 * 1000));
}

/**
 * Profile's Verses number (Marius, Dec 14): every verse read (on screen a few seconds in the reader), together with
 * every highlighted or bookmarked verse, each verse counted once.
 */
export function versesReadCount(read: string[], study: Parameters<typeof markedVerseCount>[0]): number {
  const all = new Set(read);
  for (const [id, item] of Object.entries(study?.marks ?? {})) if (item.bookmark || item.color) all.add(id);
  return all.size;
}

/** Verses the person highlighted in the Bible (the same list My Study shows; notes, Tags and Collections are gone), from this device's synced study data. */
export function markedVerseCount(study: { marks?: Record<string, { bookmark?: boolean; color?: string; note?: string; tags?: string; collections?: string[] }> } | null): number {
  return Object.values(study?.marks ?? {}).filter(item => item.bookmark || item.color).length;
}
