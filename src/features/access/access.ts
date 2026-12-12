import type { AppTab, UserAccount } from '../../types';

/**
 * Per-person access switches (Marius, Dec 12 2026). The admin chooses each one in
 * Settings → People & Accounts; ministry roles are labels only and never grant access.
 * Admins always have everything. Keep the keys in step with profiles_access_known in
 * supabase/migrations/20261212100000_user_roles_and_access.sql.
 */
export type AccessKey =
  | 'tab_schedules' | 'tab_celebrants' | 'tab_songs' | 'tab_setlists'
  | 'ministry_helps' | 'post_outlines'
  | 'todo_setlist' | 'todo_song_numbers' | 'todo_choir' | 'todo_outline'
  | 'lyrics_alerts';

export const ACCESS_GROUPS: { title: string; items: { key: AccessKey; label: string; detail?: string }[] }[] = [
  { title: 'Tabs', items: [
    { key: 'tab_schedules', label: 'Schedules' },
    { key: 'tab_celebrants', label: 'Celebrants' },
    { key: 'tab_songs', label: 'Songs' },
    { key: 'tab_setlists', label: 'Setlists' },
  ] },
  { title: 'Pastoral', items: [
    { key: 'ministry_helps', label: 'Ministry Helps', detail: 'Ceremonies, verses for occasions' },
    { key: 'post_outlines', label: 'Post sermon outlines', detail: 'Also needs Add' },
  ] },
  { title: 'To do on Profile', items: [
    { key: 'todo_setlist', label: 'Setlist and Minus One' },
    { key: 'todo_song_numbers', label: 'Special number and lyrics' },
    { key: 'todo_choir', label: 'Choir song and lyrics' },
    { key: 'todo_outline', label: 'Sermon outline' },
  ] },
  { title: 'Notifications', items: [
    { key: 'lyrics_alerts', label: 'Missing lyrics alerts', detail: 'Push when Sunday lyrics are missing' },
  ] },
];
export const ACCESS_KEYS: AccessKey[] = ACCESS_GROUPS.flatMap(group => group.items.map(item => item.key));

const TAB_KEYS: Partial<Record<AppTab, AccessKey>> = {
  'special-numbers': 'tab_schedules', recognitions: 'tab_celebrants', songs: 'tab_songs', home: 'tab_setlists',
};

type AccessUser = Pick<UserAccount, 'role' | 'username' | 'access' | 'permissions'>;

/** Before the access column exists (database not yet migrated), keep the old rules. */
function legacyAccess(user: AccessUser, key: AccessKey): boolean {
  if (key.startsWith('tab_')) return true;
  const pastor = user.username?.toLowerCase() === 'qnlbcpastor';
  if (key === 'ministry_helps' || key === 'todo_outline') return pastor;
  if (key === 'post_outlines') return Boolean(user.permissions?.canAdd);
  return false;
}

export function hasAccess(user: AccessUser | null | undefined, key: AccessKey): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!Array.isArray(user.access)) return legacyAccess(user, key);
  return user.access.includes(key);
}

/** Whether the bottom-bar tab is shown to this person. Profile is always there. */
export function canSeeTab(user: AccessUser | null | undefined, tab: AppTab): boolean {
  const key = TAB_KEYS[tab];
  return key ? hasAccess(user, key) : true;
}

/** Which access switch shows a Sunday to-do item on Profile (the Bible reminder is personal, so always shown). */
export function todoAccessKey(itemId: string): AccessKey | null {
  if (itemId === 'bible') return null;
  if (itemId === 'outline') return 'todo_outline';
  if (itemId === 'setlist' || itemId === 'minus-one') return 'todo_setlist';
  if (itemId === 'special-number' || itemId.startsWith('sn-')) return 'todo_song_numbers';
  if (itemId === 'choir' || itemId.startsWith('choir')) return 'todo_choir';
  return 'todo_setlist';
}
