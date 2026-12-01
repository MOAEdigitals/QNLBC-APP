import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string)?.trim() || '';
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string)?.trim() || '';
const clientUrl = supabaseUrl || 'https://placeholder-project.supabase.co';
const authStorageKey = `sb-${new URL(clientUrl).hostname.split('.')[0]}-auth-token`;
const signedOutStorageKey = `${authStorageKey}-device-signed-out`;
let deviceSessionBlocked = false;
const volatileStorage = new Map<string, string>();
const deviceStorage = {
  getItem(key: string) {
    try { return window.localStorage.getItem(key) ?? volatileStorage.get(key) ?? null; }
    catch { return volatileStorage.get(key) ?? null; }
  },
  setItem(key: string, value: string) {
    volatileStorage.set(key, value);
    try { window.localStorage.setItem(key, value); volatileStorage.delete(key); } catch {}
  },
  removeItem(key: string) {
    volatileStorage.delete(key);
    try { window.localStorage.removeItem(key); } catch {}
  },
};

export function isDeviceSessionBlocked() {
  return deviceSessionBlocked || deviceStorage.getItem(signedOutStorageKey) === '1';
}

export function allowDeviceAuthSession() {
  deviceSessionBlocked = false;
  deviceStorage.removeItem(signedOutStorageKey);
}

function getDeviceAuth() {
  if (isDeviceSessionBlocked()) return;
  try {
    return JSON.parse(deviceStorage.getItem(authStorageKey) || 'null') as
      { access_token?: unknown; user?: { id?: unknown } } | null;
  } catch { /* A missing device session needs no remote revocation. */ }
}

export function getDeviceAuthToken(): string | undefined {
  const token = getDeviceAuth()?.access_token;
  if (typeof token === 'string') return token;
}

export function getDeviceAuthUserId(): string | undefined {
  const id = getDeviceAuth()?.user?.id;
  if (typeof id === 'string') return id;
}

export function clearDeviceAuthSession() {
  deviceSessionBlocked = true;
  deviceStorage.setItem(signedOutStorageKey, '1');
  deviceStorage.removeItem(authStorageKey);
  deviceStorage.removeItem(`${authStorageKey}-user`);
}

export function isDeviceAuthStorageChange(event: StorageEvent) {
  return event.key === signedOutStorageKey || (event.key === authStorageKey && event.newValue === null);
}

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabasePublishableKey &&
    !supabaseUrl.includes('placeholder')
  );
};

// Singleton Supabase client instance
// If environment variables are not yet provided, initialize with safe fallback to prevent fatal module crashing
export const supabase: SupabaseClient = createClient(
  clientUrl,
  supabasePublishableKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy',
  {
    auth: {
      persistSession: true,
      storageKey: authStorageKey,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: {
        getItem: key => isDeviceSessionBlocked() ? null : deviceStorage.getItem(key),
        setItem: (key, value) => { if (!isDeviceSessionBlocked()) deviceStorage.setItem(key, value); },
        removeItem: key => deviceStorage.removeItem(key),
      },
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);

export async function revokeDeviceAuthSession(token?: string): Promise<void> {
  if (!token) return;
  const { error } = await supabase.auth.admin.signOut(token, 'local');
  if (error && error.status !== 401 && error.status !== 403 && error.status !== 404) throw error;
}
