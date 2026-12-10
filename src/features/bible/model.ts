import bookData from './books.json' with { type: 'json' };
import versionData from './versions.json' with { type: 'json' };

export type VerseRef = { book: string; chapter: number; verse: number };
export type BibleText = { version: string; books: Record<string, Record<number, [number, string][]>> };
export type BibleVersion = (typeof versionData)[number];
export const bibleVersions = versionData;
export const bibleBooks = bookData.map(([id, en, tl, ...aliases]) => ({ id, en, tl, aliases }));
export const firstVerse = { book: 'GEN', chapter: 1, verse: 1 };
export const referenceKey = ({ book, chapter, verse }: VerseRef) => `${book}.${chapter}.${verse}`;

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const normalizeBook = (value: string) => normalize(value).replace(/[^a-z0-9]/g, '');
// Each name also without the Tagalog "Mga Taga" / "Mga" / "Ang" lead-in, so "filipos" finds "Mga Taga Filipos".
const nameKeys = (name: string) => {
  const key = normalizeBook(name);
  const short = key.replace(/^(\d?)(?:angmga|mgataga|mga|ang)/, '$1');
  return short && short !== key ? [key, short] : [key];
};
const bookLookup = new Map(bibleBooks.flatMap(book =>
  [book.id, book.en, book.tl, ...book.aliases].flatMap(nameKeys).map(key => [key, book.id] as const)
));
const lookupEntries = [...bookLookup];

function editDistance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length];
}
// Typos allowed grow with length: 1 for short names, 2 from 6 letters, 3 from 10.
const typoBudget = (length: number) => length >= 10 ? 3 : length >= 6 ? 2 : 1;

// Unique-prefix lookup for short forms not listed as aliases ("rom", "genes", "apoc"); ambiguous prefixes ("jo") don't match.
function findBook(name: string) {
  const key = normalizeBook(name);
  const exact = bookLookup.get(key);
  if (exact || key.length < 3) return exact;
  const hits = new Set(lookupEntries.filter(([alias]) => alias.startsWith(key)).map(([, id]) => id));
  if (hits.size) return hits.size === 1 ? [...hits][0] : undefined;
  // Misspellings ("ecclesiates", "habakuk", "deutoronomy"): the single closest name within the typo budget.
  if (key.length < 4) return undefined;
  let best = Infinity; let found = new Set<string>();
  for (const [alias, id] of lookupEntries) {
    const distance = editDistance(key, alias);
    if (distance < best) { best = distance; found = new Set([id]); }
    else if (distance === best) found.add(id);
  }
  return best <= typoBudget(key.length) && found.size === 1 ? [...found][0] : undefined;
}

/** Books to offer while typing a reference: name prefix first, then near-misses. Returns the typed chapter/verse too. */
export function suggestBooks(input: string, limit = 5): { book: string; chapter: number; verse: number; label: 'book' | 'chapter' | 'verse' }[] {
  const match = /^(\d?\s*[^\d]+?)\s*(?:(\d{1,3})(?:\s*[:.\s]\s*(\d{1,3}))?)?(?:\s*[-–]\s*\d{1,3})?$/u.exec(input.trim().replace(/\s+/g, ' '));
  if (!match) return [];
  const key = normalizeBook(match[1]);
  if (key.replace(/\d/g, '').length < 2) return [];
  const chapter = Number(match[2] ?? 1) || 1; const verse = Number(match[3] ?? 1) || 1;
  const label = match[3] ? 'verse' as const : match[2] ? 'chapter' as const : 'book' as const;
  const scored = new Map<string, number>();
  for (const [alias, id] of lookupEntries) {
    const score = alias.startsWith(key) ? 0 : key.length >= 3 ? editDistance(key, alias.slice(0, key.length)) : Infinity;
    if (score <= (score === 0 ? 0 : typoBudget(key.length)) && score < (scored.get(id) ?? Infinity)) scored.set(id, score);
  }
  const order = new Map(bibleBooks.map((book, index) => [book.id, index]));
  return [...scored].sort((a, b) => a[1] - b[1] || order.get(a[0])! - order.get(b[0])!).slice(0, limit).map(([book]) => ({ book, chapter, verse, label }));
}

// Forgiving reference search (Marius, Dec 10): "john 3 16", "jn 3.16", "JUAN 3:16" and "john 3:16-18" all mean John 3:16.
export function parseReference(input: string): VerseRef | null {
  const match = /^(.+?)\s*(\d{1,3})(?:\s*[:.\s]\s*(\d{1,3}))?(?:\s*[-–]\s*\d{1,3})?$/u.exec(input.trim().replace(/\s+/g, ' '));
  if (!match) return null;
  const [, name, rawChapter, rawVerse = '1'] = match;
  const book = findBook(name);
  const chapter = Number(rawChapter);
  const verse = Number(rawVerse);
  return book && chapter > 0 && verse > 0 ? { book, chapter, verse } : null;
}

export const bookName = (id: string, language = 'en') => { const book = bibleBooks.find(item => item.id === id); return (language === 'tl' ? book?.tl : book?.en) ?? id; };

export function referenceLabel(ref: VerseRef, language = 'en') {
  const book = bibleBooks.find(item => item.id === ref.book);
  return `${(language === 'tl' ? book?.tl : book?.en) ?? ref.book} ${ref.chapter}:${ref.verse}`;
}

export const chapterVerses = (bible: BibleText | undefined, ref: VerseRef) => bible?.books[ref.book]?.[ref.chapter] ?? [];

export function adjacentChapter(bible: BibleText, ref: VerseRef, step: 1 | -1): VerseRef | null {
  const chapter = ref.chapter + step;
  if (bible.books[ref.book]?.[chapter]) return { ...ref, chapter, verse: 1 };
  const book = bibleBooks[bibleBooks.findIndex(item => item.id === ref.book) + step]?.id;
  if (!book || !bible.books[book]) return null;
  const chapters = Object.keys(bible.books[book]).map(Number).sort((a, b) => a - b);
  return { book, chapter: step === 1 ? chapters[0] : chapters.at(-1)!, verse: 1 };
}

export function searchBible(bible: BibleText, query: string, limit = 60) {
  const terms = normalize(query).trim().split(/\s+/u).filter(Boolean);
  const results: { ref: VerseRef; text: string }[] = [];
  if (!terms.length || limit < 1) return results;
  for (const { id: book } of bibleBooks) {
    for (const [chapter, verses] of Object.entries(bible.books[book] ?? {})) {
      for (const [verse, text] of verses) {
        const haystack = normalize(text);
        if (!terms.every(term => haystack.includes(term))) continue;
        results.push({ ref: { book, chapter: Number(chapter), verse }, text });
        if (results.length === limit) return results;
      }
    }
  }
  return results;
}
