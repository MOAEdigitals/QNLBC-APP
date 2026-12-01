import { PUBLIC_APP_URL } from './setlistSharing.ts';

export function formatAccountAccess(username: string, code: string, expiresAt: string): string {
  if (!username.trim() || !/^[a-f0-9]{48}$/.test(code) || !(Date.parse(expiresAt) > Date.now())) {
    throw new Error('Issue a new setup or reset code.');
  }
  return [
    `Open QNLBC: ${PUBLIC_APP_URL}`,
    'Choose “Use a setup or reset code” and set your own password.',
    `Username: ${username}`,
    `One-time code: ${code}`,
    'The code expires 15 minutes after issue. Keep it private.',
  ].join('\n');
}
