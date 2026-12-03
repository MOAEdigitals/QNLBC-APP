import type { Setlist, SetlistSongItem, Song } from '../types';

export type StageSong = Pick<Song, 'id' | 'title' | 'lyrics'>;

export function setlistStageSongs(setlist: Setlist, resolve: (id?: string, title?: string) => Song | undefined): StageSong[] {
  const result: StageSong[] = [];
  function add(title?: string, slot?: SetlistSongItem) {
    if (!title?.trim()) return;
    const song = resolve(slot?.songId || slot?.song_id, title);
    const mode = slot?.lyricsMode ?? slot?.lyrics_mode;
    const lyrics = mode === 'snapshot' || mode === 'custom'
      ? slot?.lyricsSnapshot ?? slot?.lyrics_snapshot
      : song?.lyrics;
    result.push({ id: song?.id ?? slot?.id ?? title, title: song?.title ?? title.trim(), lyrics: lyrics ?? '' });
  }
  add(setlist.welcomeSong || setlist.welcome_song);
  const sections = !setlist.type || setlist.type === 'sunday'
    ? [setlist.sundaySchool, setlist.worshipService] : [setlist.program];
  for (const section of sections) {
    for (const slot of section?.songs ?? []) add(slot.title, slot);
  }
  add(setlist.themeSong || setlist.theme_song);
  add(setlist.closingSong || setlist.closing_song);
  return result;
}
