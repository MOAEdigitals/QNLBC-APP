import { Capacitor } from '@capacitor/core';
import { BIBLE_TEXT_CACHE } from '../../utils/storage';
import { DEFAULT_APP_URL } from '../../utils/releaseConfig';
import commentaryList from './commentaries.json';
import { bibleBooks } from './model';
import { linkTopics, type Topic } from './topics';

export type StudyWord = string | [text: string, ...numbers: string[]];
type BookStudy = { verses: Record<string, [references: string[], words: StudyWord[]]> };
type Lexicon = Record<string, [headword: string, definition: string]>;

// Bump when the per-book study files change, so devices that cached the old files fetch the new ones
// (Dec 10, 2026: commentary notes moved out of the book files into public/bible/commentary/).
const BOOK_STUDY_VERSION = 'refs-words-1';
const isBookFile = (name: string) => bibleBooks.some(book => book.id === name);

async function loadStudyAsset<T>(name: string, fileUrl?: string): Promise<T> {
  const plainUrl = fileUrl ?? new URL(`${import.meta.env.BASE_URL}bible/study/${name}.json`, location.href).href;
  const url = fileUrl ?? (isBookFile(name) ? `${plainUrl}?v=${BOOK_STUDY_VERSION}` : plainUrl);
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
let linkedTopics: Topic[] | undefined;

function loadOnce<T>(requests: Map<string, Promise<T>>, file: string) {
  const loaded = requests.get(file);
  if (loaded) return loaded;
  const pending = loadStudyAsset<T>(file).catch(error => { requests.delete(file); throw error; });
  requests.set(file, pending);
  return pending;
}

/** Commentaries Marius chose (Dec 10, 2026), all public domain except Robertson (free non-commercial). Listed in
 *  commentaries.json, so a new one shows up in Reading settings > Commentary and verse study by itself.
 *  Barnes and Darby are bundled for offline use. The rest are online only (Marius: "online lang, hindi offline"):
 *  the Android build leaves their files out (vite.config.ts), the app fetches a chapter from the web app when it is
 *  read, and nothing is kept in the offline cache. */
type CommentaryInfo = { id: string; name: string; title: string; covers: string; books: 'nt' | 'all' | string; perChapter: boolean; online: boolean };
export const commentaries = commentaryList as CommentaryInfo[];
export type CommentaryId = string;
const COMMENTARY_VERSION = '1';

function commentaryUrl(id: CommentaryId, book: string, chapter: number) {
  const online = commentaries.find(item => item.id === id)?.online;
  const base = online && Capacitor.isNativePlatform() ? (import.meta.env.VITE_PUBLIC_APP_URL || DEFAULT_APP_URL) : new URL(import.meta.env.BASE_URL, location.href).href;
  return new URL(`bible/commentary/${id}/${book}/${chapter}.json?v=${COMMENTARY_VERSION}`, base.endsWith('/') ? base : `${base}/`).href;
}
async function fetchOnline(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Study source unavailable');
  return response.json() as Promise<Record<string, string>>;
}

const commentaryRequests = new Map<string, Promise<Record<string, string>>>();
function loadCommentaryChapter(id: CommentaryId, book: string, chapter: number) {
  const key = `${id}/${book}/${chapter}`;
  const loaded = commentaryRequests.get(key);
  if (loaded) return loaded;
  const url = commentaryUrl(id, book, chapter);
  const pending = (commentaries.find(item => item.id === id)?.online ? fetchOnline(url) : loadStudyAsset<Record<string, string>>(key, url)).catch(error => { commentaryRequests.delete(key); throw error; });
  commentaryRequests.set(key, pending);
  return pending;
}

const isNewTestament = (book: string) => bibleBooks.findIndex(item => item.id === book) >= bibleBooks.findIndex(item => item.id === 'MAT');
/** Commentaries that cover this book at all. */
export const commentariesFor = (book: string) => commentaries.filter(item => item.books === 'all' || (item.books === 'nt' ? isNewTestament(book) : item.books.split(',').includes(book)));

export type CommentaryNote = { intro: string; text: string; range: number | null; wholeChapter?: boolean };
/** One commentary's note on a verse. A note written on a range of verses ("Verses 2-16") is shown on each verse of
 *  the range, with range set to its first verse. Verse 1 also carries the chapter introduction, if the work has one.
 *  A chapter the commentary is silent on resolves to an empty note; a network failure rejects. */
export async function loadCommentary(id: CommentaryId, book: string, chapter: number, verse: number): Promise<CommentaryNote> {
  let notes: Record<string, string>;
  try { notes = await loadCommentaryChapter(id, book, chapter); }
  catch (error) {
    if (error instanceof Error && error.message === 'Study source unavailable') return { intro: '', text: '', range: null };
    throw error;
  }
  if (commentaries.find(item => item.id === id)?.perChapter) return { intro: '', text: notes[0] ?? '', range: null, wholeChapter: true };
  const own = notes[verse] ?? '';
  const range = own.startsWith('@') ? Number(own.slice(1)) : null;
  return { intro: verse === 1 ? notes[0] ?? '' : '', text: range === null ? own : notes[range] ?? '', range };
}

export async function loadVerseStudy(reference: string) {
  const [book, chapter, verse] = reference.split('.');
  if (!bibleBooks.some(item => item.id === book)) throw new Error('Invalid study reference');
  const study = await loadOnce(bookRequests, book);
  const [refs, words] = study.verses[`${chapter}.${verse}`] ?? [[], []];
  return { refs, words };
}

export async function loadStrongEntries(numbers: string[]) {
  return (await Promise.all(numbers.map(async number => {
    const lexicon = await loadOnce(lexiconRequests, number.startsWith('H') ? 'hebrew' : 'greek');
    return { number, details: lexicon[number] };
  }))).filter(entry => entry.details);
}

/** Nave's Topical Bible, bundled like the other study sources and kept for offline use after the first load. */
export async function loadTopics() {
  const { topics } = await loadOnce(topicRequests, 'topics');
  return linkedTopics ??= linkTopics(topics);
}

// Which commentaries each account wants in verse study (Marius, Dec 10: some want one, some several, some all).
// Saved per account on the device, like the other personal Bible preferences. Default: the offline ones (Barnes, Darby);
// the online-only ones are there to turn on.
const enabledKey = (userId: string) => `qnlbc-bible-commentaries:${userId}`;
export function enabledCommentaries(userId: string): CommentaryId[] {
  try {
    const saved = JSON.parse(localStorage.getItem(enabledKey(userId)) ?? 'null');
    if (Array.isArray(saved)) return commentaries.map(item => item.id).filter(id => saved.includes(id));
  } catch { /* unreadable: fall back to all */ }
  return commentaries.filter(item => !item.online).map(item => item.id);
}
export function setEnabledCommentaries(userId: string, ids: CommentaryId[]) {
  try { localStorage.setItem(enabledKey(userId), JSON.stringify(ids)); } catch { /* private mode */ }
}
