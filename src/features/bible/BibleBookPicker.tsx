import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { bibleBooks, chapterVerses, referenceLabel, type BibleText, type VerseRef } from './model';

export default function BibleBookPicker({ bible, position, language, onOpen }: {
  bible: BibleText; position: VerseRef; language: string; onOpen: (ref: VerseRef) => void;
}) {
  const [expandedBook, setExpandedBook] = useState(position.book);
  const currentBook = useRef<HTMLButtonElement>(null);
  useEffect(() => { currentBook.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  const verses = [...new Set([...chapterVerses(bible, position).map(([number]) => number), position.verse])].sort((a, b) => a - b);

  return <>
    <label className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--ui-surface)] pb-2 text-sm">
      <span>Jump within {referenceLabel(position, language).replace(/:\d+$/, '')}</span>
      <select className="min-h-11 rounded-xl border border-slate-300 px-2 dark:border-slate-700" aria-label="Verse" value={position.verse} onChange={event => onOpen({ ...position, verse: Number(event.target.value) })}>
        {verses.map(number => <option key={number} value={number}>Verse {number}</option>)}
      </select>
    </label>
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {bibleBooks.map(book => {
        const name = language === 'tl' ? book.tl : book.en;
        const expanded = expandedBook === book.id;
        const selected = position.book === book.id;
        return <li key={book.id}>
          <button ref={selected ? currentBook : undefined} type="button" aria-expanded={expanded} aria-current={selected ? 'location' : undefined} className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left ${selected ? 'bg-blue-100 font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-100' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`} onClick={() => setExpandedBook(expanded ? '' : book.id)}>
            {name}<ChevronDown aria-hidden="true" className={`size-4 ${expanded ? 'rotate-180' : ''}`} />
          </button>
          {expanded && <div aria-label={`${name} chapters`} className="grid grid-cols-5 gap-1.5 px-2 py-2 sm:grid-cols-8">
            {Object.keys(bible.books[book.id] ?? {}).map(Number).sort((a, b) => a - b).map(chapter => (
              <button type="button" key={chapter} aria-label={`${name} chapter ${chapter}`} aria-current={selected && position.chapter === chapter ? 'location' : undefined} className={`min-h-11 rounded-lg text-sm font-medium ${selected && position.chapter === chapter ? 'ui-primary' : 'bg-slate-100 dark:bg-slate-800'}`} onClick={() => onOpen({ book: book.id, chapter, verse: 1 })}>{chapter}</button>
            ))}
          </div>}
        </li>;
      })}
    </ul>
  </>;
}
