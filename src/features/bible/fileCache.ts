import { Capacitor } from '@capacitor/core';
import { BIBLE_TEXT_CACHE } from '../../utils/storage';

const versions: Record<string, string> = JSON.parse(import.meta.env.VITE_BIBLE_VERSIONS || '{}');

/** Address of a file in public/bible, marked with its content version so an updated file replaces the saved one. */
export function bibleFileUrl(file: string) {
  const url = new URL(`${import.meta.env.BASE_URL}bible/${file}`, location.href);
  if (versions[file]) url.searchParams.set('v', versions[file]);
  return url.href;
}

/** Reads a Bible file, keeping it in this browser after the first load. Android ships with the files, so it reads those. */
export async function readBibleFile<T>(url: string, unavailable: string, isValid: (data: T) => boolean = () => true): Promise<T> {
  const cache = typeof caches === 'undefined' || Capacitor.isNativePlatform() ? undefined
    : await caches.open(BIBLE_TEXT_CACHE).catch(() => undefined);
  const stored = await cache?.match(url).catch(() => undefined);
  if (stored) {
    try {
      const data: T = await stored.json();
      if (isValid(data)) return data;
    } catch { /* Unreadable: load it again below. */ }
    await cache?.delete(url).catch(() => undefined);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(unavailable);
  const mirror = response.clone();
  const data: T = await response.json();
  if (!isValid(data)) throw new Error(unavailable);
  if (cache) {
    await cache.delete(url, { ignoreSearch: true }).catch(() => undefined);
    await cache.put(url, mirror).catch(() => undefined);
  }
  return data;
}
