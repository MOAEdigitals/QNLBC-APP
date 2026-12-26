import type { BibleText, BibleVersion } from './model';
import { bibleFileUrl, readBibleFile } from './fileCache';

const texts = new Map<string, Promise<BibleText>>();

/** Android ships with these files. The web keeps a copy after the first successful load. */
export function loadBible(version: BibleVersion): Promise<BibleText> {
  const found = texts.get(version.id);
  if (found) return found;
  const request = readBibleFile<BibleText>(bibleFileUrl(version.file), 'Bible text could not be loaded.',
    bible => bible.version === version.id && !!bible.books)
    .catch(error => { texts.delete(version.id); throw error; });
  texts.set(version.id, request);
  return request;
}

/** Section headings by book, chapter and the verse they sit above (English only for now; see scripts/import-bible-headings.mjs). */
export type BibleHeadings = Record<string, Record<string, [number, string][]>>;
const headingFiles = new Map<string, Promise<BibleHeadings>>();
export function loadHeadings(language: string): Promise<BibleHeadings> {
  if (language !== 'en') return Promise.resolve({});
  const found = headingFiles.get(language);
  if (found) return found;
  const request = readBibleFile<BibleHeadings>(bibleFileUrl(`headings/${language}.json`), 'Headings could not be loaded.')
    .catch(error => { headingFiles.delete(language); throw error; });
  headingFiles.set(language, request);
  return request;
}
