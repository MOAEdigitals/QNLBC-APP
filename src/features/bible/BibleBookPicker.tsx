import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { bibleBooks, type BibleText, type VerseRef } from './model';

export default function BibleBookPicker({ bible, position, language, onOpen }: {
  bible: BibleText; position: VerseRef; language: string; onOpen: (ref: VerseRef) => void;
}) {
  const [expandedBook, setExpandedBook] = useState(position.book);
  const currentBook = useRef<HTMLButtonElement>(null);
  useEffect(() => { currentBook.current?.scrollIntoView?.({ block: 'nearest' }); }, []);

  return <>
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {bibleBooks.map(book => {
        const name = language === 'tl' ? book.tl : book.en;
        const expanded = expandedBook === book.id;
        const selected = position.book === book.id;
        // One scroll with a header before Genesis and before Matthew (Marius, Dec 10).
        const testament = book.id === 'GEN' ? 'Old Testament' : book.id === 'MAT' ? 'New Testament' : '';
        return <li key={book.id}>
          {testament && <h3 className={`sticky top-0 z-10 bg-[var(--ui-surface)] px-3 pb-1 ${book.id === 'MAT' ? 'mt-6 pt-4' : 'pt-3'} text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400`}>{testament}</h3>}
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
