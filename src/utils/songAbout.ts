import { bookName, chapterVerses, parseReference, type BibleText, type VerseRef } from '../features/bible/model.ts';

export type SongVerse = { reference: string; text: string; ref: VerseRef; lastVerse: number };

// Common Bible words that are English only: a verse already written in English has nothing to switch to.
const englishWords = /\b(the|and|of|is|are|in|to|for|unto|shall|thou|thy|ye|my|his|he|with)\b/i;

/**
 * Finds the Bible verse in an "About this song" text: a paragraph of its own like `Panaghoy 3:22-23: "..."`.
 * Without one, or when it is already in English, the whole text is `before`.
 */
export function splitSongAbout(about: string): { before: string; verse: SongVerse | null; after: string } {
  const paragraphs = about.trim().split(/\r?\n[^\S\n]*\r?\n/);
  for (const [index, paragraph] of paragraphs.entries()) {
    const match = /^([^\n:]*?\d+:(\d+)(?:\s*[-–]\s*(\d+))?)\s*:\s*(["“][\s\S]+)$/.exec(paragraph.trim());
    const ref = match && parseReference(match[1]);
    if (!match || !ref || englishWords.test(match[4])) continue;
    return {
      before: paragraphs.slice(0, index).join('\n\n').trim(),
      verse: { reference: match[1].trim(), text: match[4].trim(), ref, lastVerse: Math.max(ref.verse, Number(match[3] ?? match[2])) },
      after: paragraphs.slice(index + 1).join('\n\n').trim(),
    };
  }
  return { before: about.trim(), verse: null, after: '' };
}

/** The prepared English quote, cut like the Tagalog one; null when `about` now quotes another passage. */
export function preparedEnglishVerse(verse: SongVerse, prepared?: { reference: string; text: string }) {
  return prepared?.text.trim() && prepared.reference.trim() === verse.reference ? { reference: verse.reference, text: prepared.text.trim() } : null;
}

/** The same passage in an English Bible, or null when that Bible lacks any part of it. */
export function englishSongVerse(bible: BibleText, { ref, lastVerse }: SongVerse): { reference: string; text: string } | null {
  const verses = chapterVerses(bible, ref).filter(([number]) => number >= ref.verse && number <= lastVerse);
  if (verses.length !== lastVerse - ref.verse + 1) return null;
  const range = lastVerse > ref.verse ? `${ref.verse}-${lastVerse}` : ref.verse;
  return { reference: `${bookName(ref.book)} ${ref.chapter}:${range}`, text: `"${verses.map(([, text]) => text.trim()).join(' ')}"` };
}
