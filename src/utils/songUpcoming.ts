import type { ChoirEntry, PracticeGroupEntry, Setlist, Song, SpecialNumberEntry } from '../types';
import { getUpcomingSongSchedule } from './songSchedule.ts';

export type SongAppearanceKind = 'setlist' | 'song-number' | 'choir' | 'practice';
export interface SongAppearance { kind: SongAppearanceKind; id: string; date: string; label: string }

const normalize = (value?: string) => value?.trim().toLocaleLowerCase() || '';

/** Where a library song is coming up: the next setlist, plus upcoming Song Numbers, Choir and Practice entries, soonest first. */
export function upcomingSongAppearances(
  song: Song,
  lists: { setlists: Setlist[]; specialNumbers?: SpecialNumberEntry[]; choir?: ChoirEntry[]; practice?: PracticeGroupEntry[] },
  today: string,
  limit = 4,
): SongAppearance[] {
  const title = normalize(song.title);
  const matches = (item: { songId?: string; song_id?: string; songTitle?: string; song_title?: string }) => {
    const id = item.songId ?? item.song_id;
    return id ? id === song.id : !!title && normalize(item.songTitle ?? item.song_title) === title;
  };
  const found: SongAppearance[] = [];
  const setlist = getUpcomingSongSchedule(song, lists.setlists, today);
  if (setlist) found.push({ kind: 'setlist', id: setlist.id, date: setlist.date, label: setlist.title || 'Setlist' });
  for (const entry of lists.specialNumbers ?? []) {
    const date = entry.scheduledDate || entry.scheduled_date || '';
    if (date >= today && entry.status !== 'cancelled' && matches(entry)) found.push({ kind: 'song-number', id: entry.id, date, label: `Song number · ${entry.performerName || entry.performer_name || 'TBA'}` });
  }
  for (const entry of lists.choir ?? []) {
    const date = entry.date || entry.service_date || '';
    if (date >= today && !(entry.isDone ?? entry.is_done) && matches(entry)) found.push({ kind: 'choir', id: entry.id, date, label: `Choir${(entry.choirGroup || entry.choir_group) ? ` · ${entry.choirGroup || entry.choir_group}` : ''}` });
  }
  for (const entry of lists.practice ?? []) {
    const date = entry.practiceDate || entry.practice_date || entry.targetDate || entry.target_date || '';
    if (date >= today && !(entry.isDone ?? entry.is_done) && matches(entry)) found.push({ kind: 'practice', id: entry.id, date, label: `Practice · ${entry.groupName || entry.group_name || 'tracks'}` });
  }
  return found.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
