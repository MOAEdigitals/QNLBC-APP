import type { Song } from '../types';
import { compareTracksFirst } from './songTracks.ts';
import { normalizeForSearch } from './songSearch.ts';

export type SongSortMode = 'tracks-first' | 'alpha-asc' | 'alpha-desc' | 'most-sung' | 'recently-sung' | 'least-recently-sung' | 'recently-added';
export const SONG_SORT_OPTIONS: Array<{ value: SongSortMode; label: string; shortLabel: string; group: string }> = [
  { value: 'alpha-asc', label: 'Title: A–Z', shortLabel: 'A–Z', group: 'Title' },
  { value: 'alpha-desc', label: 'Title: Z–A', shortLabel: 'Z–A', group: 'Title' },
  { value: 'most-sung', label: 'Most sung', shortLabel: 'Most sung', group: 'Sung' },
  { value: 'recently-sung', label: 'Recently sung', shortLabel: 'Recently sung', group: 'Sung' },
  { value: 'least-recently-sung', label: 'Not sung recently', shortLabel: 'Not sung recently', group: 'Sung' },
  { value: 'recently-added', label: 'Recently added', shortLabel: 'Recently added', group: 'Library' },
  { value: 'tracks-first', label: 'Attached tracks first', shortLabel: 'Attached tracks first', group: 'Library' },
];

const sortKey = (userId?: string) => `qnlbc_song_sort_${userId || 'device'}`;
/** The chosen sort stays after the app closes, per account on this device. */
export function loadSongSort(userId?: string): SongSortMode {
  try {
    const saved = localStorage.getItem(sortKey(userId));
    return SONG_SORT_OPTIONS.find(option => option.value === saved)?.value ?? 'alpha-asc';
  } catch { return 'alpha-asc'; }
}
export function saveSongSort(mode: SongSortMode, userId?: string) {
  try { localStorage.setItem(sortKey(userId), mode); } catch { /* private mode: kept for this visit only */ }
}

export interface SongUse { lastDate: string | null; sungCount: number }

type SungSortMode = 'most-sung' | 'recently-sung' | 'least-recently-sung';
/** One order for the Songs tab and the song picker in setlists. Never-sung songs come last in all three. */
export function compareSung(a: { title: string; use?: SongUse }, b: { title: string; use?: SongUse }, mode: SungSortMode): number {
  const byTitle = a.title.localeCompare(b.title);
  const dateA = a.use?.lastDate || '', dateB = b.use?.lastDate || '';
  if (!dateA || !dateB) return Number(!dateA) - Number(!dateB) || byTitle;
  return (mode === 'most-sung' ? b.use!.sungCount - a.use!.sungCount || dateB.localeCompare(dateA)
    : mode === 'recently-sung' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB)) || byTitle;
}

/** Songs that were never sung always come after the ones that were, in every "sung" order. */
export function sortSongs(songs: Song[], mode: SongSortMode, useOf: (song: Song) => SongUse): Song[] {
  const byTitle = (a: Song, b: Song) => a.title.localeCompare(b.title);
  if (mode === 'tracks-first') return [...songs].sort(compareTracksFirst);
  if (mode === 'alpha-asc') return [...songs].sort(byTitle);
  if (mode === 'alpha-desc') return [...songs].sort((a, b) => byTitle(b, a));
  if (mode === 'recently-added') return [...songs].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || byTitle(a, b));
  return songs.map(song => ({ song, title: song.title, use: useOf(song) }))
    .sort((a, b) => compareSung(a, b, mode)).map(entry => entry.song);
}

export function songLetter(title: string): string {
  const first = normalizeForSearch(title)[0]?.toUpperCase() ?? '';
  return /[A-Z]/.test(first) ? first : '#';
}

/** Heading the song belongs under, or null when this order has no headings. */
export function songGroupLabel(title: string, lastDate: string | null, mode: SongSortMode, currentYear = new Date().getFullYear()): string | null {
  if (mode === 'alpha-asc' || mode === 'alpha-desc') return songLetter(title);
  if (mode !== 'recently-sung' && mode !== 'least-recently-sung') return null;
  if (!lastDate) return 'Not sung yet';
  const [year, month] = lastDate.split('-').map(Number);
  const name = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long' });
  return year === currentYear ? name : `${name} ${year}`;
}

/** Position of the first song for each letter. A letter with no songs leads to the next one that has some. */
export function letterTargets(titles: string[], descending = false): Array<{ letter: string; index: number; empty: boolean }> {
  const first = new Map<string, number>();
  titles.forEach((title, index) => { const letter = songLetter(title); if (!first.has(letter)) first.set(letter, index); });
  const letters = [...(first.has('#') ? ['#'] : []), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  if (descending) letters.reverse();
  return letters.map((letter, position) => {
    const own = first.get(letter);
    const next = own ?? letters.slice(position).map(l => first.get(l)).find(index => index !== undefined) ?? Math.max(0, titles.length - 1);
    return { letter, index: next, empty: own === undefined };
  });
}
