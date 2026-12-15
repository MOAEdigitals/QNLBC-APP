import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sundayChecklist } from '../src/utils/sundayChecklist.ts';
import { bibleStreak, markedVerseCount, versesReadCount, verseReadingMs } from '../src/utils/sundayChecklist.ts';
import { finishedPlans, readingPlans } from '../src/features/bible/readingPlanCatalog.ts';

const withTrack = (id: string, title: string, lyrics = 'la la') => ({ id, title, lyrics, attachments: [{ id: `${id}-t`, type: 'audio', category: 'minus_one', url: 'https://x/a.mp3' }] }) as any;
const bare = (id: string, title: string, lyrics = 'la la') => ({ id, title, lyrics, attachments: [] }) as any;
const songs = [withTrack('a', 'Amazing Grace'), bare('b', 'Blessed Assurance'), bare('c', 'Come Thou Fount', '')];
const setlist: any = { id: 'sun', date: '2026-12-13', type: 'sunday', presider: 'Ana',
  sundaySchool: { songLeader: 'Ben', songs: [{ id: '1', songId: 'a', title: 'Amazing Grace' }, { id: '2', songId: 'b', title: 'Blessed Assurance' }] },
  worshipService: { songLeader: 'Cy', songs: [{ id: '3', songId: 'b', title: 'Blessed Assurance' }] } };

test('the Sunday checklist lists only what is still missing, each with where to fix it', () => {
  const items = sundayChecklist({
    sunday: '2026-12-13', setlist, songs,
    specialNumbers: [{ id: 'sn', scheduledDate: '2026-12-13', performerName: 'Young Pro Men', songTitle: 'Come Thou Fount', songId: 'c', createdAt: '' }] as any,
    choir: [{ id: 'ch', date: '2026-12-13', songTitle: 'Amazing Grace', songId: 'a', createdAt: '' }] as any,
    hasOutline: false, readBibleToday: false, readingHint: '21 Days in John · Day 3 · John 3',
  });
  assert.deepEqual(items.map(item => item.id), ['minus-one', 'sn-lyrics-sn', 'outline', 'bible']);
  assert.equal(items[0].label, 'Add a Minus One for 1 song');
  assert.equal(items[0].detail, 'Blessed Assurance');
  assert.deepEqual(items[0].action, { kind: 'setlist', id: 'sun', songs: ['Blessed Assurance'] });
  assert.deepEqual(items[1].action, { kind: 'song-number', id: 'sn' });
  assert.equal(items[3].detail, '21 Days in John · Day 3 · John 3');
});

test('missing setlist, special number and choir song are flagged; unloaded data is not', () => {
  const items = sundayChecklist({ sunday: '2026-12-13', songs, specialNumbers: [], choir: [{ id: 'old', date: '2026-12-06', songTitle: 'X', createdAt: '' }] as any, hasOutline: true, readBibleToday: true });
  assert.deepEqual(items.map(item => item.id), ['setlist', 'special-number', 'choir']);
  assert.deepEqual(items[1].action, { kind: 'song-numbers' });
  assert.deepEqual(items[2].action, { kind: 'choir', date: '2026-12-13' });
  const choirNoLyrics = sundayChecklist({ sunday: '2026-12-13', songs, specialNumbers: null, choir: [{ id: 'ch', date: '2026-12-13', songTitle: 'Come Thou Fount', songId: 'c', createdAt: '' }] as any, hasOutline: null, readBibleToday: true });
  assert.deepEqual(choirNoLyrics.map(item => item.id), ['setlist', 'choir-lyrics-ch']);
  assert.deepEqual(sundayChecklist({ sunday: '2026-12-13', setlist: { ...setlist, sundaySchool: { songLeader: 'B', songs: [{ id: '1', songId: 'a', title: 'Amazing Grace' }] }, worshipService: { songLeader: 'C', songs: [] } }, songs, specialNumbers: null, choir: null, hasOutline: null, readBibleToday: true }), []);
});

test('Profile shows the checklist or All set, and the reader records the day read', () => {
  const profile = readFileSync('src/components/ProfileHome.tsx', 'utf8');
  assert.match(profile, /aria-label="Sunday checklist"/);
  assert.match(profile, /To do for Sunday/);
  assert.match(profile, /All set for Sunday/);
  assert.doesNotMatch(profile, /celebrant/i);
  const reader = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  assert.match(reader, /localStorage\.setItem\(`qnlbc-bible-read:\$\{userId\}`/);
  const schedules = readFileSync('src/components/SpecialNumberTab.tsx', 'utf8');
  assert.match(schedules, /\['choir', 'Choir', Users\]/);
});

test('bibleStreak counts reading days in a row ending today or yesterday', () => {
  assert.equal(bibleStreak(['2026-12-08', '2026-12-09', '2026-12-10'], '2026-12-10'), 3);
  assert.equal(bibleStreak(['2026-12-08', '2026-12-09'], '2026-12-10'), 2);
  assert.equal(bibleStreak(['2026-12-07', '2026-12-09'], '2026-12-10'), 1);
  assert.equal(bibleStreak(['2026-12-01'], '2026-12-10'), 0);
  assert.equal(bibleStreak(['2026-11-30', '2026-12-01'], '2026-12-01'), 2);
});

test('Profile counts marked verses and finished reading plans', () => {
  // Tags and Collections were removed from the app (Marius, Dec 10): a verse with only an old collection doesn't count.
  assert.equal(markedVerseCount({ marks: { a: { bookmark: true }, b: { color: 'green' }, c: { note: 'old note' }, d: { collections: ['Hope'] }, e: {} } }), 2);
  assert.equal(markedVerseCount(null), 0);
  const plan = readingPlans[0];
  assert.equal(finishedPlans({ [plan.id]: plan.days.map((_, index) => index) }), 1);
  assert.equal(finishedPlans({ [plan.id]: [0] }), 0);
});

test('Profile Verses counts read and marked verses once each', () => {
  assert.equal(versesReadCount(['JHN.3.16', 'JHN.3.17'], { marks: { 'JHN.3.16': { color: 'yellow' }, 'PSA.23.1': { bookmark: true }, 'GEN.1.1': { note: 'old' } } }), 3);
  assert.equal(versesReadCount([], null), 0);
});

test('a verse needs reading time from its length, about 4 words a second (Dec 15)', () => {
  assert.equal(verseReadingMs(Array(20).fill('word').join(' ')), 5000);
  assert.equal(verseReadingMs(Array(50).fill('word').join(' ')), 12500);
  assert.equal(verseReadingMs('Jesus wept.'), 2000);
});

test('reader counts verses one at a time, top to bottom', () => {
  const reader = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  assert.match(reader, /rows\.find\(element => visible\.has\(element\) && !read\.has\(verseId\(element\)\)\)/);
  assert.match(reader, /progress >= verseReadingMs\(text\)/);
  assert.doesNotMatch(reader, /save\(id\); \}, 3000\)/);
});
