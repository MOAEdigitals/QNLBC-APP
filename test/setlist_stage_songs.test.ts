import test from 'node:test';
import assert from 'node:assert/strict';
import { setlistStageSongs } from '../src/utils/setlistStageSongs.ts';
import type { Setlist } from '../src/types.ts';

test('fullscreen lyrics follow the service order and retain repeated and missing songs', () => {
  const slot = { id: 'slot', title: 'Hymn', lyricsMode: 'custom' as const, lyricsSnapshot: 'Sunday verse' };
  const section = { songLeader: '', songs: [slot, { id: 'empty', title: ' ' }] };
  const list: Setlist = { id: 's', date: '', updatedAt: '', welcomeSong: 'Welcome', closing_song: 'Closing',
    theme_song: 'Theme', sundaySchool: section, worshipService: section, program: { songLeader: '', songs: [{id:'p', title:'Midweek'}] } };
  const rows = setlistStageSongs(list, () => undefined);
  assert.deepEqual(rows.map(row => row.title), ['Hymn', 'Hymn', 'Theme', 'Welcome', 'Closing']);
  assert.deepEqual(rows.map(row => row.lyrics), ['Sunday verse', 'Sunday verse', '', '', '']);
  assert.deepEqual(setlistStageSongs({...list, type:'prayer_meeting'}, () => undefined).map(row => row.title), ['Welcome','Midweek','Theme','Closing']);
});

test('fullscreen songs carry the library "About this song" text, even with setlist-only lyrics', () => {
  const list: Setlist = { id: 's', date: '', updatedAt: '', worshipService: { songLeader: '', songs: [
    { id: 'slot', title: 'Hymn', lyricsMode: 'custom', lyricsSnapshot: 'Sunday verse' }] } };
  const [row] = setlistStageSongs(list, () => ({ id: 'song', title: 'Hymn', lyrics: 'Library', about: 'Grace', aboutVerseEnglish: { reference: 'John 1:16', text: 'grace for grace' }, updatedAt: '' }));
  assert.equal(row.about, 'Grace');
  assert.equal(row.aboutVerseEnglish?.reference, 'John 1:16');
  assert.equal(row.lyrics, 'Sunday verse');
});
