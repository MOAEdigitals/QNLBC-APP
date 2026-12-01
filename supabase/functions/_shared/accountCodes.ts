export async function hashAccountCode(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function randomAccountSecret(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function issueAccountCode(admin: any, callerId: string, userId: string) {
  const code = randomAccountSecret(24);
  const { data: expiresAt, error } = await admin.rpc('issue_account_access_code', {
    p_caller: callerId,
    p_target: userId,
    p_code_hash: await hashAccountCode(code),
  });
  if (error || typeof expiresAt !== 'string') throw new Error('Could not issue a code. Check that the account is active and try again.');
  return { code, expiresAt };
}
