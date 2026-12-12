import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACCESS_KEYS, canSeeTab, hasAccess, todoAccessKey } from '../src/features/access/access.ts';
import { swipeDestination } from '../src/utils/swipeNavigation.ts';

const member = (access: string[] | null, extra: object = {}) => ({ role: 'user' as const, username: 'member1', access, permissions: { canAdd: true, canEdit: true, canDelete: false, canUpload: true }, ...extra });

test('admins have every access; others only what the admin turned on', () => {
  for (const key of ACCESS_KEYS) assert.equal(hasAccess({ role: 'admin', username: 'qnlbcadmin', access: [] }, key), true);
  assert.equal(hasAccess(member(['ministry_helps']), 'ministry_helps'), true);
  assert.equal(hasAccess(member([]), 'ministry_helps'), false);
  assert.equal(hasAccess(null, 'tab_songs'), false);
});

test('roles never grant access: a Pastor label alone does not open Ministry Helps', () => {
  assert.equal(hasAccess(member([], { ministryRoleIds: ['pastor-role'] }), 'ministry_helps'), false);
});

test('before the database update, the old rules still apply', () => {
  assert.equal(hasAccess(member(null), 'tab_setlists'), true);
  assert.equal(hasAccess(member(null, { username: 'qnlbcpastor' }), 'ministry_helps'), true);
  assert.equal(hasAccess(member(null), 'ministry_helps'), false);
  assert.equal(hasAccess(member(null), 'post_outlines'), true);
});

test('hidden tabs are skipped by the bottom bar and swipes; Profile always stays', () => {
  const user = member(['tab_schedules', 'tab_setlists']);
  assert.equal(canSeeTab(user, 'songs'), false);
  assert.equal(canSeeTab(user, 'settings'), true);
  const tabs = (['special-numbers', 'recognitions', 'songs', 'home'] as const).filter(tab => canSeeTab(user, tab));
  assert.deepEqual(swipeDestination('special-numbers', 'practice', 1, [...tabs]), { tab: 'home', subtab: undefined });
});

test('each Sunday to-do item maps to its switch; the Bible reminder is for everyone', () => {
  assert.equal(todoAccessKey('bible'), null);
  assert.equal(todoAccessKey('minus-one'), 'todo_setlist');
  assert.equal(todoAccessKey('sn-lyrics-1'), 'todo_song_numbers');
  assert.equal(todoAccessKey('choir-lyrics-1'), 'todo_choir');
  assert.equal(todoAccessKey('outline'), 'todo_outline');
});

test('the database allows exactly the access keys the app knows', () => {
  const sql = readFileSync('supabase/migrations/20261212100000_user_roles_and_access.sql', 'utf8');
  const known = sql.match(/profiles_access_known check \(access <@ array\[([\s\S]*?)\]/)![1].match(/'([a-z_]+)'/g)!.map(item => item.slice(1, -1));
  assert.deepEqual([...known].sort(), [...ACCESS_KEYS].sort());
});
