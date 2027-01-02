import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSongs } from '../src/utils/songSort.ts';
import { buildSongUsageMap, getSongUsageHistoryFromMap, timeAgo } from '../src/utils/songSearch.ts';
import type { Setlist, Song } from '../src/types.ts';

const songs = ['Delta', 'Alpha', 'Charlie', 'Bravo'].map(title => ({ id: title, title, lyrics: '' }) as Song);
const use: Record<string, { lastDate: string | null; sungCount: number }> = {
  Alpha: { lastDate: null, sungCount: 0 }, Bravo: { lastDate: '2026-12-27', sungCount: 1 },
  Charlie: { lastDate: '2026-08-23', sungCount: 2 }, Delta: { lastDate: null, sungCount: 0 },
};
const order = (mode: Parameters<typeof sortSongs>[1]) => sortSongs(songs, mode, song => use[song.title]).map(song => song.title);

test('songs never sung come last in every sung order', () => {
  assert.deepEqual(order('least-recently-sung'), ['Charlie', 'Bravo', 'Alpha', 'Delta']);
  assert.deepEqual(order('recently-sung'), ['Bravo', 'Charlie', 'Alpha', 'Delta']);
  assert.deepEqual(order('most-sung'), ['Charlie', 'Bravo', 'Alpha', 'Delta']);
  assert.deepEqual(order('alpha-desc'), ['Delta', 'Charlie', 'Bravo', 'Alpha']);
});
test('last sung reads as days, weeks, months or years ago', () => {
  assert.deepEqual([0, 1, 6, 7, 13, 14, 29, 30, 60, 364, 365, 800].map(timeAgo), ['Today', '1 day ago', '6 days ago', '1 week ago', '1 week ago', '2 weeks ago', '4 weeks ago', '1 month ago', '2 months ago', '11 months ago', '1 year ago', '2 years ago']);
});
test('the sung count leaves out lineups that have not happened yet', () => {
  const setlists = ['2027-01-10', '2026-12-27', '2026-12-20'].map(date => ({ date, welcomeSong: 'Give Thanks' }) as Setlist);
  const history = getSongUsageHistoryFromMap('Give Thanks', buildSongUsageMap(setlists, '2027-01-02'), '2027-01-02');
  assert.deepEqual([history.sungCount, history.totalCount], [2, 3]);
});
