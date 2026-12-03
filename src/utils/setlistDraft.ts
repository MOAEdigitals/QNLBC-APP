import type { Setlist, SetlistSongItem, Song } from '../types';
import { songResolver } from './linkedSongs.ts';

/** A duplicate stays a draft; identities and stale service dates never carry over. */
export function duplicateSetlist(source: Setlist, date: string, uuid: () => string): Setlist {
  const copy: Setlist = JSON.parse(JSON.stringify(source));
  copy.id = uuid(); copy.date = date; delete copy.service_date;
  delete copy.revision; delete copy.displayOrder; delete copy.display_order;
  delete copy.deletedAt; delete copy.deleted_at;
  delete copy.created_at; delete copy.updated_at;
  copy.createdAt = copy.updatedAt = new Date().toISOString();
  for (const section of [copy.sundaySchool, copy.worshipService, copy.program]) {
    if (!section) continue;
    section.songs = section.songs.map(slot => {
      const result = { ...slot, id: uuid() }; delete result.revision; return result;
    });
  }
  return copy;
}

export type SongRepair = 'lyrics' | 'minus_one';
export interface ReadinessIssue { label: string; detail: string; repair?: SongRepair; songId?: string }
export function setlistReadiness(setlist: Setlist, songs: Song[], checkTracks = true): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const sunday = !setlist.type || setlist.type === 'sunday';
  const sections = sunday ? [['Sunday School', setlist.sundaySchool], ['Worship Service', setlist.worshipService]] as const
    : [['Program', setlist.program]] as const;
  if (setlist.type !== 'prayer_meeting' && !setlist.presider?.trim()) issues.push({ label: 'Presider', detail: 'Not assigned' });
  const theme = setlist.themeSong?.trim() || setlist.theme_song?.trim();
  const resolveSong = songResolver(songs);
  const checkSong = (slot: SetlistSongItem, label: string) => {
    if (!slot.title?.trim()) { issues.push({ label, detail: 'No song selected' }); return; }
    const id = slot.songId || slot.song_id;
    const song = resolveSong(id, slot.title);
    const mode = slot.lyricsMode || slot.lyrics_mode;
    const lyrics = mode && mode !== 'live' ? slot.lyricsSnapshot ?? slot.lyrics_snapshot : song?.lyrics;
    if (!lyrics?.trim()) issues.push({ label: slot.title, detail: 'Lyrics missing', repair: 'lyrics', songId: !mode || mode === 'live' ? song?.id : undefined });
    if (checkTracks && !song?.minusOneLink?.trim() && !song?.minus_one_link?.trim() && !song?.attachments?.some(track =>
      (!track.category || track.category === 'minus_one') && ['audio', 'video', 'link'].includes(track.type) &&
      (track.url?.trim() || track.urlOrData?.trim()))) {
      issues.push({ label: slot.title, detail: 'Minus One missing', repair: 'minus_one', songId: song?.id });
    }
  };
  for (const [name, section] of sections) {
    if (!section?.songLeader?.trim()) issues.push({ label: `${name} song leader`, detail: 'Not assigned' });
    const slots = section?.songs ?? [];
    const titles = new Set(slots.map(slot => slot.title?.trim().toLowerCase()).filter(Boolean));
    if (name === 'Worship Service' && theme) titles.add(theme.toLowerCase());
    const minimum = sunday ? (name === 'Sunday School' ? 2 : 3) : 1;
    if (titles.size < minimum) {
      issues.push({ label: name, detail: sunday ? `${titles.size} of ${minimum} songs selected` : 'No songs selected' });
    }
    slots.forEach((slot, index) => checkSong(slot, `${name} song ${index + 1}`));
  }
  for (const [label, title] of [['Welcome song', setlist.welcomeSong || setlist.welcome_song], ['Closing song', setlist.closingSong || setlist.closing_song], ['Theme song', theme]]) {
    if (title) checkSong({ id: '', title }, label!);
  }
  if (!checkTracks) issues.push({ label: 'Minus One tracks', detail: 'Go online to verify' });
  return issues;
}
