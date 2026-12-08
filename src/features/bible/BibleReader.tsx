import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { copyWithFeedback } from '../../services/clipboard';
import { loadBible } from './data';
import { makeVerseCard, shareVerseImage, shareVerseText } from './share';
import BibleReminders from './BibleReminders';
import ReadingPlans from './ReadingPlans';
import { BibleTopics, VerseStudy } from './VerseStudy';
import { bilingualVerse, syncSavedBibleVerse, type BibleOpenRequest } from './notifications';
import {
  adjacentChapter, bibleBooks, bibleVersions, chapterVerses, firstVerse, parseReference, referenceKey,
  referenceLabel, searchBible, type BibleText, type VerseRef,
} from './model';

const field = 'min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900';
const action = 'ui-secondary inline-flex min-h-11 min-w-11 items-center justify-center gap-2 disabled:opacity-50';
const colors = {
  yellow: 'bg-amber-100 dark:bg-amber-900/70',
  green: 'bg-emerald-100 dark:bg-emerald-900/70',
  pink: 'bg-pink-100 dark:bg-pink-900/70',
  blue: 'bg-sky-100 dark:bg-sky-900/70',
};
type Mark = { ref: VerseRef; bookmark?: boolean; color?: keyof typeof colors; note?: string; tags?: string; collections?: string[] };
type QueuedVerse = { ref: VerseRef; active: boolean; id: string };
type Study = {
  version: string; position: VerseRef; size: number; spacing: number; theme: 'app' | 'light' | 'dark';
  parallel: boolean; marks: Record<string, Mark>; pending: Record<string, QueuedVerse>;
};
const defaults: Study = { version: 'kjv', position: firstVerse, size: 18, spacing: 1.6, theme: 'app', parallel: false, marks: {}, pending: {} };
const modes = ['Reader', 'My Study', 'Topics', 'Reading Plans', 'Reminders'] as const;

function readStudy(key: string): Study {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; }
  catch { return defaults; }
}

export default function BibleReader({ userId, isAdmin = false, readOnly = false, openRequest, onRequestHandled, onInsertVerse }: {
  userId: string; isAdmin?: boolean; readOnly?: boolean; openRequest?: BibleOpenRequest | null; onRequestHandled?: () => void; onInsertVerse?: (text: string) => void;
}) {
  const key = `qnlbc-bible-study:${userId}`;
  const [reading, setReading] = useState(() => readStudy(key));
  const [mode, setMode] = useState<typeof modes[number]>('Reader');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [filter, setFilter] = useState('all');
  const [collection, setCollection] = useState('');
  const [openVerse, setOpenVerse] = useState<string | null>(null);
  const [openStudy, setOpenStudy] = useState<string | null>(null);
  const [books, setBooks] = useState<Record<string, BibleText>>({});
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const [jump, setJump] = useState<VerseRef | null>(() => reading.position.verse > 1 ? reading.position : null);
  const [image, setImage] = useState<{ key: string; file: File } | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  const syncBusy = useRef(false);
  const [syncError, setSyncError] = useState('');
  const [syncAttempt, setSyncAttempt] = useState(0);
  const ref = reading.position;
  const version = bibleVersions.find(item => item.id === reading.version) ?? bibleVersions[0];
  const alternate = bibleVersions.find(item => item.language !== version.language);
  const english = version.language === 'en' ? version : bibleVersions.find(item => item.id === 'kjv') ?? alternate;
  const tagalog = bibleVersions.find(item => item.language === 'tl');
  const bible = books[version.id];
  const canonical = books[tagalog?.id ?? ''] ?? bible;
  const primaryVerses = chapterVerses(bible, ref);
  const secondaryVerses = reading.parallel
    ? chapterVerses(books[(version.language === 'tl' ? english : tagalog)?.id ?? ''], ref) : [];
  const verses = reading.parallel
    ? [...new Set([...primaryVerses, ...secondaryVerses].map(([number]) => number))].sort((a, b) => a - b)
    : primaryVerses.map(([number]) => number);
  const primaryText = new Map(primaryVerses);
  const secondaryText = new Map(secondaryVerses);
  const chapterOptions = Object.keys(canonical?.books[ref.book] ?? {}).map(Number).sort((a, b) => a - b);
  const verseOptions = [...new Set([...chapterVerses(canonical, ref).map(([number]) => number), ref.verse])].sort((a, b) => a - b);
  const previous = canonical ? adjacentChapter(canonical, ref, -1) : null;
  const next = canonical ? adjacentChapter(canonical, ref, 1) : null;
  function showVerse(position: VerseRef) {
    setReading(current => ({ ...current, position }));
    setSubmitted('');
    setOpenVerse(null);
    setMode('Reader');
    setJump(position);
  }

  useEffect(() => {
    let active = true;
    setLoadError('');
    for (const item of bibleVersions) {
      void loadBible(item).then(text => {
        if (active) setBooks(current => ({ ...current, [item.id]: text }));
      }, () => { if (active && item.id === version.id) setLoadError(`Could not load ${item.shortLabel}. Connect and try again.`); });
    }
    return () => { active = false; };
  }, [retry, version.id]);
  useEffect(() => {
    if (!openRequest) return;
    setReading(current => ({ ...current, position: openRequest.ref, version: openRequest.language === 'tl' ? 'adb1905' : 'kjv', parallel: openRequest.language === 'both' }));
    setOpenVerse(null);
    setSubmitted('');
    setMode('Reader');
    setJump(openRequest.ref);
    onRequestHandled?.();
  }, [openRequest, onRequestHandled]);
  useEffect(() => {
    const resume = () => setSyncAttempt(count => count + 1);
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, []);
  useEffect(() => {
    if (readOnly || !navigator.onLine || syncBusy.current || !books.kjv || !books.adb1905) return;
    const entry = Object.entries(reading.pending)[0];
    if (!entry) return;
    const [id, item] = entry;
    const text = item.active ? bilingualVerse(books, item.ref) : null;
    if (item.active && !text) { setSyncError('Both translations are needed to sync this collection verse.'); return; }
    syncBusy.current = true;
    void syncSavedBibleVerse(userId, item.ref, text).then(() => {
      syncBusy.current = false;
      setSyncError('');
      setReading(current => {
        if (current.pending[id]?.id !== item.id) return { ...current };
        const pending = { ...current.pending };
        delete pending[id];
        return { ...current, pending };
      });
      setSyncAttempt(count => count + 1);
    }, () => {
      syncBusy.current = false;
      setSyncError('This device saved the verse. Daily reminders will use it after sync succeeds.');
    });
  }, [readOnly, books, reading.pending, userId, syncAttempt]);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(reading)); setLocalError(''); }
    catch { setLocalError('This device could not save your Bible reading and study data.'); }
  }, [key, reading]);
  useEffect(() => {
    if (!jump || !bible || mode !== 'Reader') return;
    const frame = requestAnimationFrame(() => {
      const id = referenceKey(jump);
      (document.getElementById(`bible-verse-${id}`) ?? document.getElementById('bible-chapter'))?.scrollIntoView?.({ block: 'start' });
      setJump(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, bible, mode]);

  function search(value: string) {
    setNotice('');
    setMode('Reader');
    const target = parseReference(value);
    if (!target) { setSubmitted(value.trim()); return; }
    if (!chapterVerses(canonical, target).some(([number]) => number === target.verse)) {
      setNotice('That verse could not be found. Check the book, chapter, and verse.');
      return;
    }
    showVerse(target);
  }

  function mark(position: VerseRef, changes: Partial<Mark>) {
    const id = referenceKey(position);
    const queued = changes.collections ? { ref: position, active: !!changes.collections.length, id: crypto.randomUUID() } : null;
    setReading(current => ({
      ...current, position,
      marks: { ...current.marks, [id]: { ref: position, ...current.marks[id], ...changes } },
      pending: queued ? { ...current.pending, [id]: queued } : current.pending,
    }));
  }
  const displayedMarks = Object.values(reading.marks).filter(item => {
    const searchable = [referenceLabel(item.ref), referenceLabel(item.ref, 'tl'), item.tags, item.note, ...(item.collections ?? [])].join(' ').toLowerCase();
    if (!searchable.includes(collection.trim().toLowerCase())) return false;
    if (filter === 'bookmarks') return item.bookmark;
    if (filter === 'highlights') return item.color;
    if (filter === 'notes') return item.note?.trim();
    if (filter === 'collections') return item.collections?.length;
    return item.bookmark || item.color || item.note?.trim() || item.tags?.trim() || item.collections?.length;
  });
  const results = React.useMemo(() => bible && submitted ? searchBible(bible, submitted) : [], [bible, submitted]);
  const activeRef = referenceKey(ref);
  const otherVersion = version.language === 'tl' ? english : tagalog;
  const theme = reading.theme === 'light' ? 'bg-white text-slate-950' : reading.theme === 'dark' ? 'bg-slate-950 text-slate-100' : '';

  return <div className="space-y-4" aria-label="Bible">
    <nav aria-label="Bible sections" className="flex flex-wrap gap-2">
      {modes.map(item => <button key={item} type="button" className={action} aria-pressed={mode === item} onClick={() => { setSubmitted(''); setMode(item); }}><span className={mode === item ? 'font-bold' : ''}>{item}</span></button>)}
    </nav>
    {localError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{localError}</p>}
    {syncError && <p role="status" className="text-sm">{syncError} <button type="button" className={action} onClick={() => setSyncAttempt(count => count + 1)}>Retry sync</button></p>}
    {mode === 'Reminders' ? <BibleReminders userId={userId} isAdmin={isAdmin} books={books} />
      : mode === 'Reading Plans' ? <ReadingPlans userId={userId} onOpen={showVerse} />
      : mode === 'Topics' ? <BibleTopics open={showVerse} />
      : mode === 'My Study' ? <section className="space-y-3">
      <h2 className="text-lg font-bold">My Study</h2>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Filter study entries" className={field} value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All entries</option><option value="bookmarks">Bookmarks</option><option value="highlights">Highlights</option><option value="notes">Notes</option><option value="collections">Collections</option>
        </select>
        <input className={field} aria-label="Find collection, tag, or note" placeholder="Collection, tag, or note" value={collection} onChange={event => setCollection(event.target.value)} />
      </div>
      {displayedMarks.length === 0 && <p className="text-sm text-slate-500">No matching study entries.</p>}
      {displayedMarks.map(item => <button key={referenceKey(item.ref)} type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => showVerse(item.ref)}>
        <span className="block font-semibold">{referenceLabel(item.ref, version.language)}</span>
        {item.note && <span className="block whitespace-pre-wrap text-sm">{item.note}</span>}
        {[item.tags, ...(item.collections ?? [])].some(Boolean) && <span className="block text-xs text-slate-500 dark:text-slate-400">{[item.tags, ...(item.collections ?? [])].filter(Boolean).join(' · ')}</span>}
      </button>)}
    </section> : <>
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); search(query); }}>
        <input className={`${field} flex-1`} aria-label="Verse reference or keyword" value={query} onChange={event => setQuery(event.target.value)} placeholder="Juan 3:16 or keyword" />
        <button className={action} disabled={!canonical || !query.trim()}>Find</button>
      </form>
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {loadError && <div role="alert"><p>{loadError}</p><button className={action} type="button" onClick={() => setRetry(count => count + 1)}>Retry</button></div>}
      {!bible && !loadError && <p role="status">Loading Bible text…</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select className={field} aria-label="Translation" value={version.id} onChange={event => setReading(current => ({ ...current, version: event.target.value }))}>{bibleVersions.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <select className={field} aria-label="Book" value={ref.book} onChange={event => showVerse({ book: event.target.value, chapter: 1, verse: 1 })}>{bibleBooks.map(book => <option key={book.id} value={book.id}>{version.language === 'tl' ? book.tl : book.en}</option>)}</select>
        <select className={field} aria-label="Chapter" value={ref.chapter} onChange={event => showVerse({ ...ref, chapter: Number(event.target.value), verse: 1 })}>{chapterOptions.map(chapter => <option key={chapter} value={chapter}>Chapter {chapter}</option>)}</select>
        <select className={field} aria-label="Verse" value={ref.verse} onChange={event => showVerse({ ...ref, verse: Number(event.target.value) })}>{verseOptions.map(verse => <option key={verse} value={verse}>Verse {verse}</option>)}</select>
      </div>
      <div className="flex flex-wrap gap-2">
        {otherVersion && <button type="button" className={action} onClick={() => setReading(current => ({ ...current, version: otherVersion.id }))}>Read in {otherVersion.language === 'tl' ? 'Tagalog' : 'English'}</button>}
        {otherVersion && <button type="button" className={action} aria-pressed={reading.parallel} onClick={() => setReading(current => ({ ...current, parallel: !current.parallel }))}>Parallel</button>}
        <details className="rounded-xl border border-slate-200 px-3 dark:border-slate-700">
          <summary className="cursor-pointer py-2.5 text-sm">Reading settings</summary>
          <div className="flex flex-wrap gap-2 pb-3">
            <label className="text-sm">Font size <input type="range" min="14" max="34" value={reading.size} onChange={event => setReading(current => ({ ...current, size: Number(event.target.value) }))} /></label>
            <label className="text-sm">Line spacing <select className={field} value={reading.spacing} onChange={event => setReading(current => ({ ...current, spacing: Number(event.target.value) }))}><option value={1.35}>Compact</option><option value={1.6}>Normal</option><option value={1.95}>Relaxed</option></select></label>
            <label className="text-sm">Theme <select className={field} value={reading.theme} onChange={event => setReading(current => ({ ...current, theme: event.target.value as Study['theme'] }))}><option value="app">Follow app</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          </div>
        </details>
      </div>
      {submitted ? <section className="space-y-2">
        <h2 className="font-bold">Search results for “{submitted}”</h2>
        <button type="button" className={action} onClick={() => setSubmitted('')}>Back to chapter</button>
        {!results.length && <p>No matching verses.</p>}
        {results.map(result => <button key={referenceKey(result.ref)} type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => showVerse(result.ref)}>
          <strong>{referenceLabel(result.ref, version.language)}</strong><span className="block text-sm">{result.text}</span>
        </button>)}
        {results.length === 60 && <p className="text-sm">Showing the first 60 results. Refine your search for more specific matches.</p>}
      </section> : bible && <section id="bible-chapter" className={`scroll-mt-16 rounded-2xl border border-slate-300/60 p-3 sm:p-5 ${theme}`}>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={action} aria-label="Previous chapter" disabled={!previous} onClick={() => previous && showVerse(previous)}><ChevronLeft className="size-5" /></button>
          <h2 className="flex items-center gap-2 text-center text-base font-semibold"><BookOpen className="size-4 shrink-0" />{referenceLabel({ ...ref, verse: 1 }, version.language).replace(/:1$/, '')}</h2>
          <button type="button" className={action} aria-label="Next chapter" disabled={!next} onClick={() => next && showVerse(next)}><ChevronRight className="size-5" /></button>
        </div>
        {!primaryText.has(ref.verse) && <p className="py-2 text-sm" role="status">{referenceLabel(ref, version.language)} is not in the main text of {version.shortLabel}.</p>}
        {reading.parallel && otherVersion && !books[otherVersion.id] && <p role="status">Parallel text is unavailable until {otherVersion.shortLabel} has loaded.</p>}
        {verses.map(number => {
          const position = { ...ref, verse: number };
          const id = referenceKey(position);
          const item = reading.marks[id];
          const text = primaryText.get(number);
          const caption = `${referenceLabel(position, version.language)} (${version.shortLabel})`;
          const quote = text ? `${text}\n— ${caption}` : '';
          const imageKey = `${version.id}:${id}`;
          return <article id={`bible-verse-${id}`} key={id} className={`scroll-mt-20 border-b border-slate-400/25 ${item?.color ? colors[item.color] : ''}`}>
            <button type="button" className={`block w-full rounded-lg px-2 py-2.5 text-left ${activeRef === id ? 'ring-1 ring-inset ring-indigo-500' : ''}`} aria-expanded={openVerse === id} onClick={() => {
              setReading(current => ({ ...current, position }));
              setOpenVerse(current => current === id ? null : id);
            }}>
              <span className={`grid gap-2 ${reading.parallel ? 'sm:grid-cols-2' : ''}`} style={{ fontSize: reading.size, lineHeight: reading.spacing }}>
                <span><sup className="mr-2 font-sans text-xs font-bold">{number}</sup>{reading.parallel && <span className="mr-2 font-sans text-xs font-semibold">{version.shortLabel}</span>}{text ?? '—'}</span>
                {reading.parallel && otherVersion && <span><span className="mr-2 font-sans text-xs font-semibold">{otherVersion.shortLabel}</span>{secondaryText.get(number) ?? '—'}</span>}
              </span>
            </button>
            {openVerse === id && <div className="space-y-3 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={action} aria-pressed={!!item?.bookmark} onClick={() => mark(position, { bookmark: !item?.bookmark })}><Bookmark className="size-4" />{item?.bookmark ? 'Bookmarked' : 'Bookmark'}</button>
                <button type="button" className={action} disabled={!quote} onClick={() => void copyWithFeedback(quote, 'Verse copied.')}><Copy className="size-4" />Copy</button>
                <button type="button" className={action} disabled={!quote} onClick={() => void shareVerseText(caption, quote).catch(error => {
                  if (error?.name !== 'AbortError') setNotice('Could not open sharing. You can still copy the verse.');
                })}>Share text</button>
                <button type="button" className={action} disabled={!text || preparingImage} onClick={async () => {
                  if (!text) return;
                  try {
                    if (image?.key === imageKey) await shareVerseImage(caption, image.file);
                    else {
                      setPreparingImage(true);
                      setImage({ key: imageKey, file: await makeVerseCard(caption, text) });
                    }
                  } catch { setNotice('Could not share the verse image.'); }
                  finally { setPreparingImage(false); }
                }}>{image?.key === imageKey ? 'Share or download image' : preparingImage ? 'Preparing image…' : 'Create image card'}</button>
                {onInsertVerse && <button type="button" className={action} disabled={!quote} onClick={() => onInsertVerse(quote)}>Insert in outline</button>}
                <select className={field} aria-label="Highlight color" value={item?.color ?? ''} onChange={event => mark(position, { color: (event.target.value || undefined) as Mark['color'] })}>
                  <option value="">No highlight</option>{Object.keys(colors).map(color => <option key={color} value={color}>{color}</option>)}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid text-sm sm:col-span-2">Verse note<textarea className={`${field} py-2`} rows={2} maxLength={8000} value={item?.note ?? ''} onChange={event => mark(position, { note: event.target.value })} /></label>
                <label className="grid text-sm">Tags<input className={field} maxLength={250} value={item?.tags ?? ''} onChange={event => mark(position, { tags: event.target.value })} /></label>
                <form className="flex items-end gap-2" onSubmit={event => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const name = String(new FormData(form).get('collection') ?? '').trim();
                  if (!name) return;
                  mark(position, { collections: [...new Set([...(item?.collections ?? []), name])] });
                  form.reset();
                }}><label className="grid min-w-0 flex-1 text-sm">Save to collection<input className={field} name="collection" maxLength={100} placeholder="Collection name" list="bible-collections" required /></label><button className={action}>Save</button></form>
              </div>
              <datalist id="bible-collections">{[...new Set(Object.values(reading.marks).flatMap(mark => mark.collections ?? []))].sort().map(name => <option key={name} value={name} />)}</datalist>
              {!!item?.collections?.length && <div className="flex flex-wrap gap-2" aria-label="Verse collections">{item.collections.map(name => <button key={name} className={action} type="button" aria-label={`Remove from ${name}`} onClick={() => mark(position, { collections: item.collections?.filter(value => value !== name) })}>{name} ×</button>)}</div>}
              <details onToggle={event => setOpenStudy(event.currentTarget.open ? id : null)}>
                <summary className="cursor-pointer py-2 text-sm font-semibold">Study tools</summary>
                {openStudy === id && <VerseStudy key={`${version.id}:${id}`} reference={id} version={version.id} text={text ?? ''} open={showVerse} />}
              </details>
            </div>}
          </article>;
        })}
      </section>}
    </>}
  </div>;
}
