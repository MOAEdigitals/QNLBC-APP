import React, { useEffect, useRef, useState } from 'react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { swipeDirection } from '../../utils/swipeNavigation';
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, Copy, LibraryBig, Search } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { copyWithFeedback } from '../../services/clipboard';
import { loadBible } from './data';
import { makeVerseCard, shareVerseImage, shareVerseText } from './share';
import ReadingPlans from './ReadingPlans';
import BibleBookPicker from './BibleBookPicker';
import { BibleTopics, VerseStudy } from './VerseStudy';
import { bilingualVerse, loadBibleMarks, syncBibleMark, syncSavedBibleVerse, type BibleOpenRequest } from './notifications';
import { isEmptyMark, mergeRemoteMarks, type DirtyMarks, type LocalMark } from './markSync';
import {
  adjacentChapter, bibleVersions, chapterVerses, firstVerse, parseReference, referenceKey,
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
type Mark = LocalMark;
type QueuedVerse = { ref: VerseRef; active: boolean; id: string };
type Study = {
  version: string; position: VerseRef; size: number; spacing: number; theme: 'app' | 'light' | 'dark';
  parallel: boolean; parallelVersion?: string; marks: Record<string, Mark>; pending: Record<string, QueuedVerse>;
  /** Marks changed on this device that still need to reach the server. */
  dirtyMarks: DirtyMarks;
  /** Whether this device has merged its marks with the server at least once. */
  marksSynced: boolean;
};
const defaults: Study = { version: 'kjv', position: firstVerse, size: 18, spacing: 1.6, theme: 'app', parallel: false, marks: {}, pending: {}, dirtyMarks: {}, marksSynced: false };
// Daily-verse reminder settings live in Settings → Notifications; admins send verses from here.
const modes = ['Reader', 'My Study', 'Topics', 'Reading Plans'] as const;

function readStudy(key: string): Study {
  try {
    const saved: Study = { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
    return {
      ...saved,
      version: bibleVersions.some(item => item.id === saved.version) ? saved.version : defaults.version,
      parallelVersion: bibleVersions.some(item => item.id === saved.parallelVersion) ? saved.parallelVersion : undefined,
    };
  }
  catch { return defaults; }
}

/** Opens a Bible screen other than the reader, such as My Study filtered to saved verses (Profile's Verses number). */
export type BibleModeRequest = { mode: 'My Study' | 'Topics' | 'Reading Plans'; filter?: 'collections' };

export default function BibleReader({ userId, readOnly = false, openRequest, onRequestHandled, modeRequest, onModeHandled, onExitTool, onInsertVerse }: {
  userId: string; isAdmin?: boolean; readOnly?: boolean; openRequest?: BibleOpenRequest | null; onRequestHandled?: () => void; modeRequest?: BibleModeRequest | null; onModeHandled?: () => void;
  /** Bible tools open from Profile tiles; leaving one returns to Profile, not to the reader. */
  onExitTool?: () => void; onInsertVerse?: (text: string) => void;
}) {
  const key = `qnlbc-bible-study:${userId}`;
  const [reading, setReading] = useState(() => readStudy(key));
  const [mode, setMode] = useState<typeof modes[number]>('Reader');
  // The tool (Topics, Reading Plans, My Study) a verse was opened from. Back returns to it as it was left.
  const [returnTo, setReturnTo] = useState<Exclude<typeof modes[number], 'Reader'> | null>(null);
  const toolScroll = useRef(0);
  const [panel, setPanel] = useState<'tools' | 'books' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [passageTitle, setPassageTitle] = useState('');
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
  const markBusy = useRef(false);
  const [marksPulled, setMarksPulled] = useState(false);
  const [markAttempt, setMarkAttempt] = useState(0);
  const [markSyncError, setMarkSyncError] = useState('');
  const ref = reading.position;
  const version = bibleVersions.find(item => item.id === reading.version) ?? bibleVersions[0];
  const alternate = bibleVersions.find(item => item.language !== version.language);
  const english = version.language === 'en' ? version : bibleVersions.find(item => item.id === 'kjv') ?? alternate;
  const tagalog = bibleVersions.find(item => item.language === 'tl');
  const languageAlternate = version.language === 'tl' ? english : tagalog;
  const otherVersion = bibleVersions.find(item => item.id === reading.parallelVersion && item.id !== version.id) ?? languageAlternate;
  const bible = books[version.id];
  // Profile's Sunday checklist asks "Read your Bible today". It clears only after a minute in the reader
  // (Manila date, this device), so tapping the checklist item and leaving does not count as reading.
  useEffect(() => {
    if (mode !== 'Reader' || !bible) return;
    const timer = setTimeout(() => {
      try { localStorage.setItem(`qnlbc-bible-read:${userId}`, new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())); } catch { /* storage unavailable */ }
    }, 60_000);
    return () => clearTimeout(timer);
  }, [mode, bible, userId]);
  const canonical = books[tagalog?.id ?? ''] ?? bible;
  const primaryVerses = chapterVerses(bible, ref);
  const secondaryVerses = reading.parallel
    ? chapterVerses(books[otherVersion?.id ?? ''], ref) : [];
  const verses = reading.parallel
    ? [...new Set([...primaryVerses, ...secondaryVerses].map(([number]) => number))].sort((a, b) => a - b)
    : primaryVerses.map(([number]) => number);
  const primaryText = new Map(primaryVerses);
  const secondaryText = new Map(secondaryVerses);
  const previous = canonical ? adjacentChapter(canonical, ref, -1) : null;
  const next = canonical ? adjacentChapter(canonical, ref, 1) : null;
  function showVerse(position: VerseRef, title = '') {
    if (mode !== 'Reader') { setReturnTo(mode); toolScroll.current = window.scrollY; }
    setReading(current => ({ ...current, position }));
    setSubmitted('');
    setSearchOpen(false);
    setPassageTitle(title);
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
    setReading(current => ({ ...current, position: openRequest.ref, version: openRequest.language === 'tl' ? 'adb1905' : 'kjv', parallel: openRequest.language === 'both', parallelVersion: openRequest.language === 'both' ? 'adb1905' : current.parallelVersion }));
    setOpenVerse(null);
    setSubmitted('');
    setSearchOpen(false);
    setPassageTitle('');
    setReturnTo(null);
    setMode('Reader');
    setJump(openRequest.ref);
    onRequestHandled?.();
  }, [openRequest, onRequestHandled]);
  useEffect(() => {
    if (!modeRequest) return;
    setReturnTo(null);
    setMode(modeRequest.mode);
    if (modeRequest.filter) { setFilter(modeRequest.filter); setCollection(''); }
    onModeHandled?.();
  }, [modeRequest, onModeHandled]);
  useEffect(() => {
    const resume = () => { setSyncAttempt(count => count + 1); setMarkAttempt(count => count + 1); };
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
    if (readOnly || marksPulled || !navigator.onLine) return;
    let active = true;
    void loadBibleMarks(userId).then(remote => {
      if (!active) return;
      setReading(current => {
        const merged = mergeRemoteMarks(current.marks, current.dirtyMarks, remote, !current.marksSynced, () => crypto.randomUUID());
        return { ...current, marks: merged.marks, dirtyMarks: merged.dirty, marksSynced: true };
      });
      setMarksPulled(true);
      setMarkSyncError('');
    }, () => { if (active) setMarkSyncError('Your highlights and notes are saved on this device. They will sync to your other devices when you reconnect.'); });
    return () => { active = false; };
  }, [readOnly, marksPulled, userId, markAttempt]);
  useEffect(() => {
    if (readOnly || !marksPulled || markBusy.current) return;
    const entry = Object.entries(reading.dirtyMarks)[0];
    if (!entry) return;
    const [id, change] = entry;
    const item = reading.marks[id];
    const timer = setTimeout(() => {
      if (!navigator.onLine || !item?.ref) return;
      markBusy.current = true;
      void syncBibleMark(userId, item.ref, isEmptyMark(item) ? null : item).then(() => {
        markBusy.current = false;
        setMarkSyncError('');
        setReading(current => {
          if (current.dirtyMarks[id] !== change) return { ...current };
          const dirtyMarks = { ...current.dirtyMarks };
          delete dirtyMarks[id];
          return { ...current, dirtyMarks };
        });
      }, () => {
        markBusy.current = false;
        setMarkSyncError('Your highlights and notes are saved on this device. They will sync to your other devices when you reconnect.');
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [readOnly, marksPulled, reading.dirtyMarks, reading.marks, userId, markAttempt]);
  useEffect(() => {
    if (!jump || !bible || mode !== 'Reader') return;
    const frame = requestAnimationFrame(() => {
      const id = referenceKey(jump);
      const chapter = document.getElementById('bible-chapter');
      (jump.verse === 1 ? chapter : document.getElementById(`bible-verse-${id}`) ?? chapter)?.scrollIntoView?.({ block: 'start' });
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
      marks: { ...current.marks, [id]: { ref: position, ...current.marks[id], ...changes, updatedAt: Date.now() } },
      pending: queued ? { ...current.pending, [id]: queued } : current.pending,
      dirtyMarks: { ...current.dirtyMarks, [id]: crypto.randomUUID() },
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
  // Back (Android, browser or the header link) closes the innermost Bible screen first:
  // verse tools, then search results, then the search box, then a Study/Topics/Plans screen.
  // A tool opened from a Profile tile is left with Back to Profile (the app's Back handles that).
  useBackLayer(mode !== 'Reader' && !onExitTool, () => setMode('Reader'));
  function backToTool() {
    if (!returnTo) return;
    const top = toolScroll.current;
    setMode(returnTo); setReturnTo(null); setOpenVerse(null); setSubmitted(''); setSearchOpen(false);
    requestAnimationFrame(() => window.scrollTo({ top }));
  }
  useBackLayer(mode === 'Reader' && !!returnTo, backToTool);
  useBackLayer(mode === 'Reader' && searchOpen, () => { setSearchOpen(false); setQuery(''); });
  useBackLayer(mode === 'Reader' && !!submitted, () => setSubmitted(''));
  useBackLayer(mode === 'Reader' && !!openVerse, () => setOpenVerse(null));
  const chapterSwipe = useRef<{ x: number; y: number; time: number } | null>(null);
  const results = React.useMemo(() => bible && submitted ? searchBible(bible, submitted) : [], [bible, submitted]);
  const activeRef = referenceKey(ref);
  const toolMode = mode !== 'Reader' ? mode : returnTo;
  const chapterLabel = referenceLabel(ref, version.language).replace(/:\d+$/, '');
  const versionChip = `${field} font-semibold`;
  const theme = reading.theme === 'light' ? 'bg-white text-slate-950' : reading.theme === 'dark' ? 'bg-slate-950 text-slate-100' : '';

  return <div className="space-y-4" aria-label="Bible">
    <header className="flex min-w-0 items-center justify-between gap-2" aria-label="Bible controls">
      {mode === 'Reader' && returnTo && <button type="button" className={action} onClick={backToTool}><ChevronLeft aria-hidden="true" className="size-4" />{returnTo}</button>}
      {mode !== 'Reader' && (onExitTool
        ? <button type="button" className={action} onClick={onExitTool}><ChevronLeft aria-hidden="true" className="size-4" />Profile</button>
        : <button type="button" className={action} onClick={() => setMode('Reader')}><ChevronLeft aria-hidden="true" className="size-4" />Reader</button>)}
      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        {mode === 'Reader' && <button type="button" className={action} aria-label="Search Bible" aria-expanded={searchOpen} onClick={() => setSearchOpen(open => !open)}><Search aria-hidden="true" className="size-4" /></button>}
        {mode === 'Reader' && <button type="button" className={action} aria-label="Reading settings" aria-haspopup="dialog" onClick={() => setPanel('tools')}><LibraryBig aria-hidden="true" className="size-4" /></button>}
        {mode === 'Reader' && <select className={versionChip} aria-label="Translation" title={version.label} value={version.id} onChange={event => setReading(current => ({ ...current, version: event.target.value }))}>
          {bibleVersions.map(item => <option key={item.id} value={item.id} aria-label={item.label}>{item.shortLabel}</option>)}
        </select>}
      </div>
    </header>
    {/* My Study, Topics and Reading Plans open from Profile tiles; this sheet keeps the reading settings. */}
    <BottomSheet open={panel === 'tools'} title="Reading settings" onClose={() => setPanel(null)}>
      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {languageAlternate && <button type="button" className={action} onClick={() => setReading(current => ({ ...current, version: languageAlternate.id }))}>Read in {languageAlternate.language === 'tl' ? 'Tagalog' : 'English'}</button>}
          {otherVersion && <button type="button" className={action} aria-pressed={reading.parallel} onClick={() => setReading(current => ({ ...current, parallel: !current.parallel }))}>Parallel</button>}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid min-h-11 text-sm">Font size <input type="range" min="14" max="34" value={reading.size} onChange={event => setReading(current => ({ ...current, size: Number(event.target.value) }))} /></label>
          <label className="grid text-sm">Line spacing <select className={field} value={reading.spacing} onChange={event => setReading(current => ({ ...current, spacing: Number(event.target.value) }))}><option value={1.35}>Compact</option><option value={1.6}>Normal</option><option value={1.95}>Relaxed</option></select></label>
          <label className="grid text-sm">Theme <select className={field} value={reading.theme} onChange={event => setReading(current => ({ ...current, theme: event.target.value as Study['theme'] }))}><option value="app">Follow app</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        </div>
      </section>
    </BottomSheet>
    <BottomSheet open={panel === 'books'} title="Books" onClose={() => setPanel(null)}>
      {panel === 'books' && canonical && <BibleBookPicker bible={canonical} position={ref} language={version.language} onOpen={position => { setPanel(null); showVerse(position); }} />}
    </BottomSheet>
    {localError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{localError}</p>}
    {syncError && <p role="status" className="text-sm">{syncError} <button type="button" className={action} onClick={() => setSyncAttempt(count => count + 1)}>Retry sync</button></p>}
    {markSyncError && <p role="status" className="text-sm">{markSyncError} <button type="button" className={action} onClick={() => setMarkAttempt(count => count + 1)}>Retry sync</button></p>}
    {toolMode && <div hidden={mode === 'Reader'}>{toolMode === 'Reading Plans' ? <section><h2 className="mb-3 text-lg font-bold">Reading Plans</h2><ReadingPlans userId={userId} language={version.language} onOpen={showVerse} /></section>
      : toolMode === 'Topics' ? <BibleTopics open={showVerse} language={version.language} />
      : <section className="space-y-3">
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
    </section>}</div>}
    {mode === 'Reader' && <>
      {searchOpen && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); search(query); }}>
        <input autoFocus className={`${field} flex-1`} aria-label="Verse reference or keyword" value={query} onChange={event => setQuery(event.target.value)} placeholder="Juan 3:16 or keyword" />
        <button className={action} disabled={!canonical || !query.trim()}>Find</button>
      </form>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {loadError && <div role="alert"><p>{loadError}</p><button className={action} type="button" onClick={() => setRetry(count => count + 1)}>Retry</button></div>}
      {!bible && !loadError && <p role="status">Loading Bible text…</p>}
      {submitted ? <section className="space-y-2">
        <h2 className="font-bold">Search results for “{submitted}”</h2>
        <button type="button" className={action} onClick={() => setSubmitted('')}>Back to chapter</button>
        {!results.length && <p>No matching verses.</p>}
        {results.map(result => <button key={referenceKey(result.ref)} type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => showVerse(result.ref)}>
          <strong>{referenceLabel(result.ref, version.language)}</strong><span className="block text-sm">{result.text}</span>
        </button>)}
        {results.length === 60 && <p className="text-sm">Showing the first 60 results. Refine your search for more specific matches.</p>}
      </section> : bible && <section id="bible-chapter" data-no-swipe onTouchStart={event => {
        const touch = event.touches[0];
        chapterSwipe.current = event.touches.length === 1 && !window.getSelection()?.toString() && !(event.target as Element).closest?.('input, textarea, select, form, details, [aria-label="Parallel translations"]') ? { x: touch.clientX, y: touch.clientY, time: performance.now() } : null;
      }} onTouchEnd={event => {
        const start = chapterSwipe.current; chapterSwipe.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch) return;
        // Swipe left for the next chapter, right for the previous one, like a book.
        const direction = swipeDirection(start.x, start.y, touch.clientX, touch.clientY, window.innerWidth, performance.now() - start.time);
        const target = direction === 1 ? next : direction === -1 ? previous : null;
        if (target) { event.preventDefault(); showVerse(target); }
      }} className={`mx-auto max-w-3xl scroll-mt-16 rounded-xl px-2 pb-3 sm:px-6 ${theme}`}>
        <h2 className="px-2 pt-4 pb-3 font-serif text-2xl font-semibold">{passageTitle || chapterLabel}</h2>
        {!primaryText.has(ref.verse) && <p className="py-2 text-sm" role="status">{referenceLabel(ref, version.language)} is not in the main text of {version.shortLabel}.</p>}
        {reading.parallel && otherVersion && !books[otherVersion.id] && <p role="status">Parallel text is unavailable until {otherVersion.shortLabel} has loaded.</p>}
        {reading.parallel && otherVersion && <div aria-label="Parallel translations" className="grid grid-cols-[auto_1fr] items-center gap-2 px-2 pb-2 text-sm font-semibold sm:grid-cols-2">
          <span>{version.shortLabel}</span>
          <label className="flex flex-wrap items-center gap-x-2"><span>Compare with</span><select aria-label="Compare with" value={otherVersion.id} className={field} onChange={event => setReading(current => ({ ...current, parallelVersion: event.target.value }))}>
            {bibleVersions.filter(item => item.id !== version.id).map(item => <option key={item.id} value={item.id} aria-label={item.label}>{item.shortLabel}</option>)}
          </select></label>
        </div>}
        {verses.map(number => {
          const position = { ...ref, verse: number };
          const id = referenceKey(position);
          const item = reading.marks[id];
          const text = primaryText.get(number);
          const caption = `${referenceLabel(position, version.language)} (${version.shortLabel})`;
          const quote = text ? `${text}\n— ${caption}` : '';
          const imageKey = `${version.id}:${id}`;
          return <article id={`bible-verse-${id}`} key={id} data-current-verse={activeRef === id || undefined} className={`scroll-mt-20 rounded-lg ${item?.color ? colors[item.color] : ''}`}>
            <button type="button" className={`block w-full rounded-lg px-2 py-1 text-left ${(activeRef === id && number !== 1) || openVerse === id ? 'ring-1 ring-inset ring-blue-500/60' : ''}`} aria-expanded={openVerse === id} onClick={() => {
              setReading(current => ({ ...current, position }));
              setOpenVerse(current => current === id ? null : id);
            }}>
              <span className={`grid gap-2 font-serif ${reading.parallel ? 'sm:grid-cols-2' : ''}`} style={{ fontSize: reading.size, lineHeight: reading.spacing }}>
                <span>{number === 1 && !reading.parallel && <span aria-hidden="true" className="float-left mr-2 text-4xl leading-none opacity-65">{ref.chapter}</span>}<sup className={`mr-1.5 font-sans text-xs opacity-75 ${number === 1 && !reading.parallel ? 'sr-only' : ''}`}>{number}</sup>{text ?? '—'}</span>
                {reading.parallel && otherVersion && <span className="border-s border-slate-400/35 ps-3">{secondaryText.get(number) ?? '—'}</span>}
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
                {openStudy === id && <VerseStudy key={id} reference={id} open={showVerse} />}
              </details>
            </div>}
          </article>;
        })}
      </section>}
      {!submitted && canonical && <nav aria-label="Chapter navigation" className="bible-chapter-nav" data-no-swipe>
        <button type="button" className={action} aria-label="Previous chapter" disabled={!previous} onClick={() => previous && showVerse(previous)}><ChevronLeft aria-hidden="true" className="size-5" /></button>
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 px-1 text-sm font-semibold" aria-haspopup="dialog" aria-label={`Choose book and chapter, ${chapterLabel}`} onClick={() => setPanel('books')}><BookOpen aria-hidden="true" className="size-4 shrink-0" />{chapterLabel}</button>
        <button type="button" className={action} aria-label="Next chapter" disabled={!next} onClick={() => next && showVerse(next)}><ChevronRight aria-hidden="true" className="size-5" /></button>
      </nav>}
    </>}
  </div>;
}
