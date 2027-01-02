import test from 'node:test';
import assert from 'node:assert/strict';
import { letterTargets, songGroupLabel, sortSongs } from '../src/utils/songSort.ts';
import { buildSongUsageMap, getSongUsageHistoryFromMap } from '../src/utils/songSearch.ts';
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
test('headings follow the order in use', () => {
  assert.equal(songGroupLabel('Ágnus', null, 'alpha-asc'), 'A');
  assert.equal(songGroupLabel('10,000 Reasons', null, 'alpha-asc'), '#');
  assert.equal(songGroupLabel('A', '2026-08-23', 'least-recently-sung', 2026), 'August');
  assert.equal(songGroupLabel('A', '2026-08-23', 'least-recently-sung', 2027), 'August 2026');
  assert.equal(songGroupLabel('A', null, 'recently-sung'), 'Not sung yet');
  assert.equal(songGroupLabel('A', '2026-08-23', 'most-sung'), null);
});
test('a letter without songs leads to the next letter that has some, in both directions', () => {
  const at = (letters: ReturnType<typeof letterTargets>, letter: string) => letters.find(entry => entry.letter === letter)!;
  const up = letterTargets(['Alpha', 'Amen', 'Charlie']);
  assert.equal(up.length, 26);
  assert.deepEqual([at(up, 'A').index, at(up, 'B').index, at(up, 'C').index, at(up, 'Z').index], [0, 2, 2, 2]);
  assert.equal(at(up, 'B').empty, true);
  const down = letterTargets(['Charlie', 'Amen', 'Alpha'], true);
  assert.equal(down[0].letter, 'Z');
  assert.deepEqual([at(down, 'Z').index, at(down, 'B').index], [0, 1]);
});
test('the sung count leaves out lineups that have not happened yet', () => {
  const setlists = ['2027-01-10', '2026-12-27', '2026-12-20'].map(date => ({ date, welcomeSong: 'Give Thanks' }) as Setlist);
  const history = getSongUsageHistoryFromMap('Give Thanks', buildSongUsageMap(setlists, '2027-01-02'), '2027-01-02');
  assert.deepEqual([history.sungCount, history.totalCount], [2, 3]);
});
