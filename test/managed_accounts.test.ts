import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const auth = readFileSync('src/components/AuthScreen.tsx', 'utf8');
const loginClient = readFileSync('src/services/accountAccess.ts', 'utf8');
const settings = readFileSync('src/components/SettingsTab.tsx', 'utf8');
const profile = readFileSync('src/services/supabaseData.ts', 'utf8');

test('login and code redemption share one route with no public registration UI', () => {
  assert.doesNotMatch(auth, /Register Account|Create Account|auth\.signUp/);
  assert.doesNotMatch(auth, /Email Address/);
  assert.match(auth, />\s*Username\s*</);
  assert.match(auth, /Use a setup or reset code/);
  assert.doesNotMatch(auth + loginClient, /signInWithPassword/);
  assert.match(loginClient, /functions\.invoke\('username-auth'/);
});

test('administrators can create managed username accounts', () => {
  assert.match(settings, /New member/);
  assert.match(settings, /await createManagedUser\(/);
  assert.match(profile, /invokeAdminFunction\('admin-create-user'/);
  assert.match(profile, /Authorization: `Bearer \$\{token\}`/);
});

test('administrators can issue and copy one-time codes', () => {
  assert.match(settings, /Generate reset code/);
  assert.match(settings, /Copy one-time code/);
  assert.match(settings, /copyWithFeedback\(formatAccountAccess\(/);
  assert.doesNotMatch(settings, /showNewMemberPassword|showMemberEditPassword/);
  assert.doesNotMatch(profile, /password_hash|passwordHash/);
});

test('profile updates reload separately instead of coercing the update response to one row', () => {
  assert.doesNotMatch(profile, /query\.select\(\)\.single\(\)/);
  assert.match(profile, /Profile updated but could not be reloaded/);
});

test('account identity is saved by the Auth transaction without a second profile write', () => {
  const update = readFileSync('supabase/functions/admin-update-user/index.ts', 'utf8');
  const migration = readFileSync('supabase/migrations/20261008_atomic_account_profile.sql', 'utf8');
  assert.match(update, /auth\.admin\.updateUserById/);
  assert.doesNotMatch(update, /from\('profiles'\)\.update/);
  assert.match(migration, /after update of raw_user_meta_data on auth\.users/);
  assert.match(migration, /values\(new\.id, handle,/);
  assert.doesNotMatch(migration, /raw_user_meta_data->>'(?:role|active|can_add|can_edit|can_delete|can_upload)'/);
  assert.match(settings, /memberSaveLock\.current = true/);
  assert.match(settings, /Account created, but member refresh failed/);
  assert.match(settings, /Account saved, but member refresh failed/);
});

test('username underscores are treated literally when signing in', () => {
  const login = readFileSync('supabase/functions/username-auth/index.ts', 'utf8');
  assert.match(login, /handle\.replaceAll\('_', '\\\\_'\)/);
  assert.match(login, /ilike\('username', literalHandle\)/);
});
