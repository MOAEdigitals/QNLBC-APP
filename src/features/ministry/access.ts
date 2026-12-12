import type { UserAccount } from '../../types';
import { hasAccess } from '../access/access.ts';

/** Ministry Helps: admins, and anyone the admin turned it on for in Settings (Marius, Dec 12). */
export function canSeeMinistryHelps(user: Pick<UserAccount, 'role' | 'username' | 'access' | 'permissions'> | null | undefined): boolean {
  return hasAccess(user, 'ministry_helps');
}
