import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { upcomingSongAppearances } from '../src/utils/songUpcoming.ts';

test('a song lists where it is coming up across setlists, song numbers, choir and practice, soonest first', () => {
  const song: any = { id: 'song-1', title: 'Amazing Grace' };
  const list = upcomingSongAppearances(song, {
    setlists: [{ id: 'past', date: '2026-12-06', worshipService: { songLeader: '', songs: [{ id: 'x', songId: 'song-1', title: 'Amazing Grace' }] } },
      { id: 'sun', date: '2026-12-13', title: 'Sunday Service', worshipService: { songLeader: '', songs: [{ id: 'y', songId: 'song-1', title: 'Amazing Grace' }] } }] as any,
    specialNumbers: [{ id: 'sn', scheduledDate: '2026-12-20', performerName: 'Joy', songTitle: 'amazing grace', createdAt: '' },
      { id: 'cancel', scheduledDate: '2026-12-21', performerName: 'X', songId: 'song-1', status: 'cancelled', createdAt: '' }] as any,
    choir: [{ id: 'ch', date: '2026-12-11', songTitle: 'Other', songId: 'song-1', choirGroup: 'Youth', createdAt: '' },
      { id: 'done', date: '2026-12-12', songTitle: 'Amazing Grace', isDone: true, createdAt: '' }] as any,
    practice: [{ id: 'pr', groupName: 'Song leaders', practiceDate: '2026-12-12', songTitle: 'Amazing Grace', lyrics: '' },
      { id: 'other', groupName: 'X', practiceDate: '2026-12-12', songTitle: 'Other', songId: 'song-2', lyrics: '' }] as any,
  }, '2026-12-10');
  assert.deepEqual(list.map(item => `${item.kind}:${item.id}:${item.date}`), ['choir:ch:2026-12-11', 'practice:pr:2026-12-12', 'setlist:sun:2026-12-13', 'song-number:sn:2026-12-20']);
  assert.equal(list[0].label, 'Choir · Youth');
  assert.equal(list[3].label, 'Song number · Joy');
  assert.equal(upcomingSongAppearances(song, { setlists: [] }, '2026-12-10').length, 0);
});

test('Songs shows Coming up and opens Choir or Practice entries in Schedules', () => {
  const songs = readFileSync('src/components/SongsTab.tsx', 'utf8');
  assert.match(songs, /aria-label="Coming up"/);
  const schedules = readFileSync('src/components/SpecialNumberTab.tsx', 'utf8');
  assert.match(schedules, /if \(entryRequest\.subtab === 'practice'\) setSelectedPracticeId\(entryRequest\.id\);/);
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /setScheduleEntryRequest\(\{ subtab: item\.kind, id: item\.id \}\)/);
});
