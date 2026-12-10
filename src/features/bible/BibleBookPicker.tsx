import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { bibleBooks, type BibleText, type VerseRef } from './model';

export default function BibleBookPicker({ bible, position, language, onOpen }: {
  bible: BibleText; position: VerseRef; language: string; onOpen: (ref: VerseRef) => void;
}) {
  const [expandedBook, setExpandedBook] = useState(position.book);
  // Old and New Testament are separate lists (Marius, Dec 10); opens on the testament of the book being read.
  const newTestamentStart = bibleBooks.findIndex(book => book.id === 'MAT');
  const isNew = (id: string) => bibleBooks.findIndex(book => book.id === id) >= newTestamentStart;
  const [testament, setTestament] = useState<'old' | 'new'>(isNew(position.book) ? 'new' : 'old');
  const shownBooks = bibleBooks.filter(book => isNew(book.id) === (testament === 'new'));
  const currentBook = useRef<HTMLButtonElement>(null);
  useEffect(() => { currentBook.current?.scrollIntoView?.({ block: 'nearest' }); }, []);

  return <>
    <div role="tablist" aria-label="Testament" className="sticky top-0 z-10 mb-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
      {([['old', 'Old Testament'], ['new', 'New Testament']] as const).map(([value, label]) => (
        <button key={value} type="button" role="tab" aria-selected={testament === value} className={`min-h-11 rounded-lg text-sm font-semibold ${testament === value ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`} onClick={() => setTestament(value)}>{label}</button>
      ))}
    </div>
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {shownBooks.map(book => {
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
