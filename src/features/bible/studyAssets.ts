import { BIBLE_TEXT_CACHE } from '../../utils/storage';
import { bibleBooks } from './model';
import type { Topic } from './topics';

export type StudyWord = string | [text: string, ...numbers: string[]];
type BookStudy = { notes: string[]; verses: Record<string, [references: string[], note: number | null, words: StudyWord[]]> };
type Lexicon = Record<string, [headword: string, definition: string]>;

async function loadStudyAsset<T>(name: string): Promise<T> {
  const url = new URL(`${import.meta.env.BASE_URL}bible/study/${name}.json`, location.href).href;
  const cache = typeof caches === 'undefined' ? undefined : await caches.open(BIBLE_TEXT_CACHE).catch(() => undefined);
  const stored = await cache?.match(url).catch(() => undefined);
  if (stored) {
    try { return await stored.json(); }
    catch { await cache?.delete(url).catch(() => undefined); }
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error('Study source unavailable');
  const mirror = response.clone();
  const data = await response.json();
  if (cache) await cache.put(url, mirror).catch(() => undefined);
  return data;
}

const bookRequests = new Map<string, Promise<BookStudy>>();
const lexiconRequests = new Map<string, Promise<Lexicon>>();
const topicRequests = new Map<string, Promise<{ topics: Topic[] }>>();

function loadOnce<T>(requests: Map<string, Promise<T>>, file: string) {
  const loaded = requests.get(file);
  if (loaded) return loaded;
  const pending = loadStudyAsset<T>(file).catch(error => { requests.delete(file); throw error; });
  requests.set(file, pending);
  return pending;
}

export async function loadVerseStudy(reference: string) {
  const [book, chapter, verse] = reference.split('.');
  if (!bibleBooks.some(item => item.id === book)) throw new Error('Invalid study reference');
  const study = await loadOnce(bookRequests, book);
  const [refs, note, words] = study.verses[`${chapter}.${verse}`] ?? [[], null, []];
  return { refs, commentary: note === null ? '' : study.notes[note], words };
}

export async function loadStrongEntries(numbers: string[]) {
  return (await Promise.all(numbers.map(async number => {
    const lexicon = await loadOnce(lexiconRequests, number.startsWith('H') ? 'hebrew' : 'greek');
    return { number, details: lexicon[number] };
  }))).filter(entry => entry.details);
}

/** Nave's Topical Bible, bundled like the other study sources and kept for offline use after the first load. */
export async function loadTopics() {
  return (await loadOnce(topicRequests, 'topics')).topics;
}
