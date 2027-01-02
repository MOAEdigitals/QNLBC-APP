import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trackDownloadName, trackLabels, trackSource } from '../src/utils/trackName.ts';

test('downloaded tracks are named Title - Minus One/Plus One - Source', () => {
  assert.equal(trackDownloadName('Way Maker', { name: 'Ministers Hub', category: 'minus_one' }), 'Way Maker - Minus One - Ministers Hub');
  assert.equal(trackDownloadName('Way Maker', { name: 'Ministers Hub.mp3', category: 'plus_one' }), 'Way Maker - Plus One - Ministers Hub');
  assert.equal(trackDownloadName('Way Maker', { name: 'Minus One' }), 'Way Maker - Minus One');
  assert.equal(trackDownloadName('A/B: Song?', { name: 'Hub' }), 'A B Song - Minus One - Hub');
});

test('Settings shows one Sign out button', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.doesNotMatch(app, /ui-settings-row text-rose-600[^\n]*Sign out/);
  assert.match(readFileSync('src/components/SettingsTab.tsx', 'utf8'), /Sign out<\/button>/);
});

test('admins get Delete history and can change a member picture', () => {
  const settings = readFileSync('src/components/SettingsTab.tsx', 'utf8');
  assert.match(settings, /deleted: 'Delete history'/);
  assert.match(settings, /adminSetMemberAvatar\(member\.id/);
  const sql = readFileSync('supabase/migrations/20261214040000_deletion_history_and_admin_avatars.sql', 'utf8');
  assert.match(sql, /create or replace function public\.list_deletion_log/);
  assert.match(sql, /if not qnlbc_private\.caller_is_admin\(\)/);
});

test('Topics page shows grouped topics that all exist, and an A–Z list', async () => {
  const { topicGroups, topicsByLetter, topicChipLabel } = await import('../src/features/bible/topics.ts');
  const titles = new Set((JSON.parse(readFileSync('public/bible/study/topics.json', 'utf8')).topics as [string][]).map(([title]) => title));
  const all = topicGroups.flatMap(([, list]) => list);
  assert.ok(all.length >= 100);
  assert.deepEqual(all.filter(title => !titles.has(title)), []);
  const letters = topicsByLetter([...titles]);
  assert.equal(letters[0][0], 'A');
  assert.equal(letters.reduce((sum, [, list]) => sum + list.length, 0), titles.size);
  assert.equal(topicChipLabel('Zeal, Religious'), 'Zeal');
});

test('add buttons are hidden for accounts without Add access', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.equal(app.match(/canAdd=\{hasPermission\('add'\)\}/g)?.length, 4);
  for (const tab of ['SongsTab', 'SetlistsTab', 'SpecialNumberTab', 'RecognitionsTab']) {
    assert.match(readFileSync(`src/components/${tab}.tsx`, 'utf8'), /\{!readOnly && canAdd && /, tab);
  }
});

test('Topics has Categories and List views, remembered per account', () => {
  const source = readFileSync('src/features/bible/VerseStudy.tsx', 'utf8');
  assert.match(source, /aria-label="Topics view"/);
  assert.match(source, /qnlbc-bible-topic-layout:/);
  const { topicGroups } = { topicGroups: [] as unknown[] };
  void topicGroups;
  for (const name of ['God and Jesus', 'Salvation', 'Worship and church', 'Christian life', 'Fruit and character', 'Family and friends', 'Hard times', 'Bible people']) assert.match(source, new RegExp(`'?${name}'?: \\{ icon:`));
});

test('a track name keeps only its artist or source', () => {
  const source = (title: string, name: string) => trackSource(title, name);
  assert.equal(source('Goodness Of God', 'Web Track Link'), '');
  assert.equal(source('Habag', 'HABAG-MINUS ONE'), '');
  assert.equal(source("Hangga't Mayrong Himig", 'HANGGAT MAYRONG HIMIG, PLUS ONE'), '');
  assert.equal(source('Dakilang Katapatan', 'DAKILANG KATAPATAN, LOWER'), 'LOWER');
  assert.equal(source('Way Maker', 'Way Maker - Minus One - Ministers Hub.mp3'), 'Ministers Hub');
  assert.equal(source('The Banner Of The Cross', 'Ministers Hub -1.5 pitch'), 'Ministers Hub -1.5 pitch');
  assert.equal(source('Joy', 'Joyful Choir'), 'Joyful Choir');
  assert.equal(source('Hark! The Herald Angels Sing', 'Kaleb Brasee - Slow'), 'Kaleb Brasee - Slow');
  assert.equal(trackDownloadName('Habag', { name: 'Habag', category: 'minus_one' }), 'Habag - Minus One');
});

test('a track without an artist still has something to tap', () => {
  const list = (...names: string[]) => names.map(name => ({ name, category: 'minus_one' as const }));
  assert.deepEqual(trackLabels('Habag', list('Habag')), ['Minus One']);
  assert.deepEqual(trackLabels('Habag', list('', 'Ministers Hub', 'Web Track Link')), ['Minus One 1', 'Ministers Hub', 'Minus One 2']);
  assert.deepEqual(trackLabels('Habag', [{ name: 'Habag', category: 'plus_one' }]), ['Plus One']);
});
