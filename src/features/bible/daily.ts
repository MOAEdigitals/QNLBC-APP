import fallback from './dailyVerses.json' with { type: 'json' };
import type { VerseRef } from './model.ts';

const dayMs = 86_400_000;
export const dailyBibleVerses: VerseRef[] = fallback;

/** The supplied date is the user's local calendar date, in YYYY-MM-DD form. */
export function selectDailyVerse(date: string, saved: readonly VerseRef[] = []): VerseRef {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Expected a calendar date.');
  const utc = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== date) throw new Error('Invalid calendar date.');
  if (saved.length) {
    const ordered = [...saved].sort((a, b) => a.book.localeCompare(b.book, 'en') || a.chapter - b.chapter || a.verse - b.verse);
    const day = utc / dayMs;
    return ordered[((day % ordered.length) + ordered.length) % ordered.length];
  }
  const monthDay = date.slice(5) === '02-29' ? '02-28' : date.slice(5);
  const index = (Date.parse(`2001-${monthDay}T00:00:00Z`) - Date.UTC(2001, 0, 1)) / dayMs;
  return dailyBibleVerses[index];
}
