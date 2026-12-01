import { allowDeviceAuthSession, clearDeviceAuthSession, revokeDeviceAuthSession, supabase } from '../supabase';
import { fetchCurrentUserProfile } from './supabaseData';

export async function signInWithUsername(username: string, password: string, accessCode?: string) {
  const { data, error } = await supabase.functions.invoke('username-auth', {
    body: { username, password, ...(accessCode && { accessCode }) },
    timeout: 20000,
  });
  if (error) {
    const response = (error as { context?: Response }).context;
    if (response?.status === 429) throw new Error('Too many attempts. Wait one minute and try again.');
    if (response?.status === 400 || (accessCode && response?.status === 503)) {
      const body = await response.json().catch(() => null);
      if (typeof body?.error === 'string') throw new Error(body.error);
    }
    throw new Error('Sign-in is temporarily unavailable. Please try again.');
  }
  if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') {
    throw new Error('Sign-in could not be confirmed. Please try again.');
  }

  allowDeviceAuthSession();
  try {
    const { data: session, error: sessionError } = await supabase.auth.setSession({
      access_token: data.access_token, refresh_token: data.refresh_token,
    });
    if (sessionError || !session.user) throw new Error('Sign-in could not be confirmed. Please try again.');
    const profile = await fetchCurrentUserProfile(session.user.id, true);
    if (!profile?.active) throw new Error('This account is unavailable. Contact your church administrator.');
    return profile;
  } catch (error) {
    clearDeviceAuthSession();
    void revokeDeviceAuthSession(data.access_token).catch(() => {});
    if (error instanceof Error) throw error;
    throw new Error('Could not verify your account. Please try again.');
  }
}
