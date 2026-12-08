import type { BibleText, BibleVersion } from './model';
import { BIBLE_TEXT_CACHE } from '../../utils/storage';

const texts = new Map<string, Promise<BibleText>>();

/** Android ships with these files. The web keeps a copy after the first successful load. */
export function loadBible(version: BibleVersion): Promise<BibleText> {
  const found = texts.get(version.id);
  if (found) return found;
  const url = new URL(`${import.meta.env.BASE_URL}bible/${version.file}`, location.href).href;
  const request = (async () => {
    const cache = typeof caches === 'undefined' ? undefined : await caches.open(BIBLE_TEXT_CACHE).catch(() => undefined);
    let response = await cache?.match(url).catch(() => undefined);
    if (!response) {
      response = await fetch(url);
      if (!response.ok) throw new Error('Bible text could not be loaded.');
      const mirror = response.clone();
      const bible: BibleText = await response.json();
      if (bible.version !== version.id || !bible.books) throw new Error('Bible text is invalid.');
      if (cache) await cache.put(url, mirror).catch(() => undefined);
      return bible;
    }
    const bible: BibleText = await response.json();
    if (bible.version !== version.id || !bible.books) {
      await cache?.delete(url).catch(() => undefined);
      throw new Error('Bible text is invalid. Please retry.');
    }
    return bible;
  })().catch(error => { texts.delete(version.id); throw error; });
  texts.set(version.id, request);
  return request;
}
