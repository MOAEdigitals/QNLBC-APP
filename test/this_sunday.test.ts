import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { namesPreview, setlistRoles, sundaySetlist, upcomingSunday, weekCelebrants } from '../src/utils/thisSunday.ts';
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

test('Profile shows the This Sunday card, and outlines open by id', () => {
  const profile = readFileSync('src/components/ProfileHome.tsx', 'utf8');
  assert.match(profile, /aria-label="This Sunday"/);
  for (const opener of ['onOpenSetlist(setlist.id)', 'onOpenCelebrants', 'onOpenOutline(outline.id)', 'onOpenReadingPlans']) assert.ok(profile.includes(opener), opener);
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /openId=\{outlineOpenId\} onOpenHandled=\{\(\) => setOutlineOpenId\(null\)\}/);
  const outlines = readFileSync('src/features/sermons/SermonOutlines.tsx', 'utf8');
  assert.match(outlines, /if \(!openId \|\| !ready \|\| \(loading && !readOnly\)\) return;/);
});
