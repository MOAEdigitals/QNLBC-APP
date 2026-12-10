import { BIBLE_TEXT_CACHE } from '../../utils/storage';
import { bibleBooks } from './model';
import type { Topic } from './topics';

export type StudyWord = string | [text: string, ...numbers: string[]];
type BookStudy = { notes: string[]; verses: Record<string, [references: string[], note: number | null, words: StudyWord[]]> };
type Lexicon = Record<string, [headword: string, definition: string]>;

// Bump when the per-book study files change, so devices that cached the old files fetch the new ones
// (Dec 10, 2026: Matthew Henry commentary replaced by the 1917 Scofield Reference Notes).
const BOOK_STUDY_VERSION = 'scofield-1';
const isBookFile = (name: string) => name === 'notes-index' || bibleBooks.some(book => book.id === name);

async function loadStudyAsset<T>(name: string): Promise<T> {
  const plainUrl = new URL(`${import.meta.env.BASE_URL}bible/study/${name}.json`, location.href).href;
  const url = isBookFile(name) ? `${plainUrl}?v=${BOOK_STUDY_VERSION}` : plainUrl;
  const cache = typeof caches === 'undefined' ? undefined : await caches.open(BIBLE_TEXT_CACHE).catch(() => undefined);
  if (url !== plainUrl) void cache?.delete(plainUrl).catch(() => undefined);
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

const noteIndexRequests = new Map<string, Promise<Record<string, Record<string, number[]>>>>();
/** Verses of a chapter that have a Scofield note (small bundled index, so the reader can mark them). */
export async function loadNotedVerses(book: string, chapter: number): Promise<Set<number>> {
  const index = await loadOnce(noteIndexRequests, `notes-index`);
  return new Set(index[book]?.[chapter] ?? []);
}

const extraRequests = new Map<string, Promise<Record<string, string>>>();
/** Baptist commentaries Marius added (Dec 10): Spurgeon's Treasury of David (whole psalm, on verse 1) and
 *  A. T. Robertson's Word Pictures (NT, per verse). One small bundled file per chapter. */
export async function loadBaptistCommentary(book: string, chapter: number, verse: number) {
  const newTestament = bibleBooks.findIndex(item => item.id === book) >= bibleBooks.findIndex(item => item.id === 'MAT');
  const [spurgeon, robertson] = await Promise.all([
    book === 'PSA' ? loadOnce(extraRequests, `spurgeon/PSA/${chapter}`).catch(() => ({} as Record<string, string>)) : undefined,
    newTestament ? loadOnce(extraRequests, `robertson/${book}/${chapter}`).catch(() => ({} as Record<string, string>)) : undefined,
  ]);
  return { spurgeon: spurgeon ? Object.values(spurgeon)[0] ?? '' : '', robertson: robertson?.[verse] ?? '' };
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
