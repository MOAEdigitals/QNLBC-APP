import { bibleBooks, referenceLabel, type VerseRef } from './model.ts';

export type TopicSection = [level: number, label: string, references: string[], seeAlso: string[]];
export type Topic = [title: string, sections: TopicSection[]];

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Topics whose name matches come first, best match first; then topics that only mention the words in a sub-topic. */
export function searchTopics(topics: readonly Topic[], query: string, limit = 60): Topic[] {
  const wanted = normalize(query);
  if (!wanted) return [];
  const terms = wanted.split(' ');
  const scored: [score: number, index: number][] = [];
  topics.forEach(([title, sections], index) => {
    const name = normalize(title);
    const score = name === wanted ? 0 : name.startsWith(wanted) ? 1 : terms.every(term => name.includes(term)) ? 2
      : sections.some(([, label]) => { const text = normalize(label); return terms.every(term => text.includes(term)); }) ? 3 : -1;
    if (score >= 0) scored.push([score, index]);
  });
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map(([, index]) => topics[index]);
}

/** Reads BOOK.CHAPTER, BOOK.CHAPTER.VERSE, BOOK.CHAPTER.VERSE-VERSE or BOOK.CHAPTER.VERSE-CHAPTER.VERSE. */
export function topicReference(value: string, language = 'en'): { ref: VerseRef; label: string } | null {
  const match = /^([1-3]?[A-Z]{2,3})\.(\d+)(?:\.(\d+)(?:-(?:(\d+)\.)?(\d+))?)?$/.exec(value);
  if (!match || !bibleBooks.some(book => book.id === match[1])) return null;
  const [, book, chapter, verse, endChapter, endVerse] = match;
  const ref = { book, chapter: Number(chapter), verse: Number(verse ?? 1) };
  const start = referenceLabel(ref, language);
  const label = !verse ? start.replace(/:\d+$/, '') : !endVerse ? start : endChapter ? `${start}–${endChapter}:${endVerse}` : `${start}–${endVerse}`;
  return { ref, label };
}
