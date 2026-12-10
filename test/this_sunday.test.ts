import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { namesPreview, servedThisYear, setlistDuties, setlistRoles, sundaySetlist, upcomingSunday, weekCelebrants } from '../src/utils/thisSunday.ts';
import { nextPlanReading, passageLabel } from '../src/features/bible/readingPlanCatalog.ts';

test('This Sunday is today on a Sunday, otherwise the coming Sunday', () => {
  assert.equal(upcomingSunday('2026-12-13'), '2026-12-13');
  assert.equal(upcomingSunday('2026-12-10'), '2026-12-13');
  assert.equal(upcomingSunday('2026-12-27'), '2026-12-27');
  assert.equal(upcomingSunday('2026-12-28'), '2027-01-03');
});

test('the Sunday setlist prefers the Sunday service and finds the person\'s roles', () => {
  const rows: any[] = [
    { id: 'event', date: '2026-12-13', type: 'event', presider: 'Ana' },
    { id: 'main', date: '2026-12-13', type: 'sunday', presider: 'Marius', worshipService: { songLeader: 'Ben & marius', songs: [] }, sundaySchool: { songLeader: 'Carlo', songs: [] } },
    { id: 'next', date: '2026-12-20', type: 'sunday' },
  ];
  const main = sundaySetlist(rows, '2026-12-13')!;
  assert.equal(main.id, 'main');
  assert.deepEqual(setlistRoles(main, ['Marius', 'mo']), ['Presider', 'Worship song leader']);
  assert.deepEqual(setlistRoles(main, [undefined, '']), []);
  assert.equal(sundaySetlist(rows, '2026-12-06'), undefined);
});

test('celebrants use the Thursday to Wednesday Sunday window', () => {
  const now = new Date(2026, 11, 10, 9); // Thursday Dec 10; window Dec 10 to Dec 16
  const result = weekCelebrants(
    [{ id: 'a', name: 'In', birthDate: '1990-12-12' }, { id: 'b', name: 'Out', birthDate: '1990-12-20' }] as any,
    [{ id: 'c', title: 'Cruz wedding', anniversaryDate: '2010-12-16', type: 'wedding' }] as any, now);
  assert.deepEqual(result.birthdays.map(item => item.id), ['a']);
  assert.deepEqual(result.anniversaries.map(item => item.id), ['c']);
  assert.equal(namesPreview(['A', 'B']), 'A and B');
  assert.equal(namesPreview(['A', 'B', 'C', 'D']), 'A, B and 2 more');
});

test('Continue reading picks the next unread day of the plan with the most progress', () => {
  assert.equal(nextPlanReading({}), null);
  const next = nextPlanReading({ john: [0, 1, 3], psalms: [0] })!;
  assert.equal(next.planId, 'john');
  assert.equal(next.dayIndex, 2);
  assert.equal(passageLabel(next.passage, 'en'), 'John 3');
  const finished = Array.from({ length: 7 }, (_, index) => index);
  assert.equal(nextPlanReading({ psalms: finished }), null);
});

test('outlines open by id', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /openId=\{outlineOpenId\} onOpenHandled=\{\(\) => setOutlineOpenId\(null\)\}/);
  const outlines = readFileSync('src/features/sermons/SermonOutlines.tsx', 'utf8');
  assert.match(outlines, /if \(!openId \|\| !ready \|\| \(loading && !readOnly\)\) return;/);
});

test('setlistDuties lists every future presider and song leader assignment, soonest first', () => {
  const setlists: any[] = [
    { id: 'past', date: '2026-12-06', presider: 'Marius' },
    { id: 'jan', date: '2027-01-10', type: 'sunday', worshipService: { songLeader: 'Marius', songs: [] } },
    { id: 'dec', date: '2026-12-13', type: 'sunday', presider: 'Marius', sundaySchool: { songLeader: 'Ana', songs: [] } },
    { id: 'pm', date: '2026-12-16', type: 'prayer_meeting', program: { songLeader: 'marius', songs: [] } },
    { id: 'other', date: '2026-12-20', presider: 'Ben' },
  ];
  const duties = setlistDuties(setlists, ['Marius'], '2026-12-10');
  assert.deepEqual(duties.map(duty => [duty.setlistId, duty.roles.join(', '), duty.label]), [
    ['dec', 'Presider', 'Sunday service'],
    ['pm', 'Program song leader', 'Prayer meeting'],
    ['jan', 'Worship song leader', 'Sunday service'],
  ]);
});

test('servedThisYear counts this year\'s setlists up to today where the person served', () => {
  const setlists: any[] = [
    { id: 'old', date: '2025-12-28', presider: 'Marius' },
    { id: 'a', date: '2026-03-01', presider: 'Marius' },
    { id: 'b', date: '2026-11-29', worshipService: { songLeader: 'Marius', songs: [] } },
    { id: 'c', date: '2026-12-06', presider: 'Ana' },
    { id: 'future', date: '2026-12-20', presider: 'Marius' },
  ];
  assert.equal(servedThisYear(setlists, ['Marius'], '2026-12-10'), 2);
});
