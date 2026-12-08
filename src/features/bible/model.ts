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
const bookLookup = new Map(bibleBooks.flatMap(book =>
  [book.id, book.en, book.tl, ...book.aliases].map(name => [normalizeBook(name), book.id] as const)
));

export function parseReference(input: string): VerseRef | null {
  const match = /^(.+?)\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3}))?$/u.exec(input.trim());
  if (!match) return null;
  const [, name, rawChapter, rawVerse = '1'] = match;
  const book = bookLookup.get(normalizeBook(name));
  const chapter = Number(rawChapter);
  const verse = Number(rawVerse);
  return book && chapter > 0 && verse > 0 ? { book, chapter, verse } : null;
}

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
