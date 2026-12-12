import type { UserAccount } from '../../types';

/** Pastor Ariel's account (same as PASTOR_USERNAME in ProfileHome). */
const PASTOR_USERNAMES = new Set(['qnlbcpastor']);

/**
 * Ministry Helps is for pastors, preachers and admins only (Marius, Dec 12).
 * Until user roles (pastor/preacher) exist in the database, that means admins and the pastor account.
 */
export function canSeeMinistryHelps(user: Pick<UserAccount, 'role' | 'username'> | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'admin' || PASTOR_USERNAMES.has(user.username?.toLowerCase() ?? '');
}
