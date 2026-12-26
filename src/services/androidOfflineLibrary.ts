import { Capacitor, registerPlugin } from '@capacitor/core';
import { ACCESS_KEYS } from '../features/access/access';
import { audioVersion } from '../utils/audioVersion';
import { fetchBirthdays, fetchAnniversaries, fetchVisitors, fetchSpecialNumbers, fetchChoirEntries, fetchPracticeEntries } from './supabaseData';
import { loadSermons } from '../features/sermons/data';
import { loadNotes } from '../features/notepad/data';
import type { ChurchActivity, Setlist, Song, UserAccount } from '../types';

const androidLibrary = registerPlugin<{
  read(): Promise<{ value?: string } | undefined>;
  write(input: { value: string }): Promise<void>;
  clear(): Promise<void>;
}>('OfflineLibrary');

import { webOfflineLibrary } from './webOfflineLibrary';

const library = () => isAndroidOfflineLibrary() ? androidLibrary : webOfflineLibrary;

export const isAndroidOfflineLibrary = () => Capacitor.getPlatform() === 'android';
export const OFFLINE_LIBRARY_MAX_AGE = 24 * 60 * 60 * 1000;
/** While the account is being checked online, a copy from the last few weeks may show first. */
export const SAVED_COPY_MAX_AGE = 30 * OFFLINE_LIBRARY_MAX_AGE;
export function hasOfflineLibraryLease(verifiedAt: unknown, now = Date.now(), maxAge = OFFLINE_LIBRARY_MAX_AGE) {
  return typeof verifiedAt === 'number' && verifiedAt <= now && now - verifiedAt < maxAge;
}
const SIGNED_OUT_KEY = 'qnlbc.android.signed-out';
export const androidSignedOut = () => {
  try { return isAndroidOfflineLibrary() && window.localStorage.getItem(SIGNED_OUT_KEY) === 'true'; }
  catch { return false; }
};
export const setAndroidSignedOut = (signedOut: boolean) => {
  if (!isAndroidOfflineLibrary()) return;
  try {
    if (signedOut) window.localStorage.setItem(SIGNED_OUT_KEY, 'true');
    else window.localStorage.removeItem(SIGNED_OUT_KEY);
  } catch {}
};

type OfflineAccount = Pick<UserAccount, 'id' | 'username' | 'displayName' | 'access' | 'avatarUrl'>;

async function fetchTextSections(userId: string, previous?: TextSections) {
  async function refresh<T>(label: string, read: () => Promise<T>, cached?: T) {
    try { return await read(); }
    catch (error) {
      console.warn('Offline section sync failed', label, error);
      return cached;
    }
  }
  const [birthdays, anniversaries, visitors, songNumbers, choir, practice, outlines, notes] = await Promise.all([
    refresh('birthdays', fetchBirthdays, previous?.birthdays),
    refresh('anniversaries', fetchAnniversaries, previous?.anniversaries),
    refresh('visitors', fetchVisitors, previous?.visitors),
    refresh('song numbers', async () => (await fetchSpecialNumbers()).map(({ minusOneLink, minus_one_link, ...row }) => row), previous?.songNumbers),
    refresh('choir', async () => (await fetchChoirEntries()).map(({ mediaAttachments, ...row }) => row), previous?.choir),
    refresh<Awaited<ReturnType<typeof fetchPracticeEntries>>>('practice', async () => (await fetchPracticeEntries()).map(({ attachments, customAttachments, parts, vocalParts, ...row }) => ({
      ...row,
      vocalParts: (vocalParts?.length ? vocalParts : parts ?? []).map(({ audioUrl, urlOrData, ...part }) => ({ ...part, downloadVersion: audioVersion(audioUrl || urlOrData) || part.downloadVersion })),
      customAttachments: (customAttachments ?? attachments ?? [])
        .filter(track => track.type === 'audio' || track.type === 'link')
        .filter(track => !/youtu(?:be\.com|\.be)/i.test(track.url || track.urlOrData || ''))
        .map(({ url, urlOrData, ...track }) => ({ ...track, downloadVersion: audioVersion(url || urlOrData) || track.downloadVersion })),
    })), previous?.practice),
    refresh('outlines', async () => (await loadSermons()).map(({ attachments, ...row }) => row), previous?.outlines),
    refresh('notes', () => loadNotes(userId), previous?.notes),
  ]);
  return { birthdays, anniversaries, visitors, songNumbers, choir, practice, outlines, notes };
}

interface TextSections {
  birthdays?: Awaited<ReturnType<typeof fetchBirthdays>>;
  anniversaries?: Awaited<ReturnType<typeof fetchAnniversaries>>;
  visitors?: Awaited<ReturnType<typeof fetchVisitors>>;
  songNumbers?: Awaited<ReturnType<typeof fetchSpecialNumbers>>;
  choir?: Awaited<ReturnType<typeof fetchChoirEntries>>;
  practice?: Awaited<ReturnType<typeof fetchPracticeEntries>>;
  outlines?: Awaited<ReturnType<typeof loadSermons>>;
  notes?: Awaited<ReturnType<typeof loadNotes>>;
}

export interface OfflineLibrary {
  user: OfflineAccount;
  verifiedAt: number;
  songs: Song[];
  setlists: Setlist[];
  activities: ChurchActivity[];
  text?: TextSections;
}

export async function readOfflineLibrary(maxAge = OFFLINE_LIBRARY_MAX_AGE): Promise<OfflineLibrary | null> {
  try {
    const result = await library().read();
    if (!result?.value) return null;
    const value = JSON.parse(result.value) as OfflineLibrary;
    if (value.user?.id && value.user.username && hasOfflineLibraryLease(value.verifiedAt, Date.now(), maxAge) && Array.isArray(value.songs)
      && Array.isArray(value.setlists) && Array.isArray(value.activities)) return value;
  } catch (error) {
    console.warn('Offline library could not be opened', error);
  }
  return null;
}

let latestSync = 0;

export async function writeOfflineLibrary(user: OfflineAccount & { role?: UserAccount['role'] }, songs: Song[], setlists: Setlist[], activities: ChurchActivity[], isCurrent: () => boolean, verifiedAt = Date.now()) {
  if (!isCurrent() || !hasOfflineLibraryLease(verifiedAt)) return;
  const sync = ++latestSync;
  const previous = await readOfflineLibrary(SAVED_COPY_MAX_AGE);
  if (!isCurrent()) return;
  const text = await fetchTextSections(user.id, previous?.user.id === user.id ? previous.text : undefined);
  if (sync !== latestSync || !isCurrent() || !hasOfflineLibraryLease(verifiedAt)) return;
  const { id, username, displayName, avatarUrl } = user;
  // The saved account opens without admin rights, so keep the admin's full list of screens.
  const access = user.role === 'admin' ? ACCESS_KEYS : user.access;
  const textSongs = songs.map(({ attachments, minusOneLink, minus_one_link, ...song }) => song);
  await library().write({ value: JSON.stringify({ user: { id, username, displayName, access, avatarUrl }, verifiedAt, songs: textSongs, setlists, activities, text }) });
  // Signed out while the copy was being saved: don't leave it behind.
  if (sync !== latestSync && !isCurrent()) await library().clear();
}

export const clearOfflineLibrary = () => {
  latestSync++;
  return library().clear();
};
