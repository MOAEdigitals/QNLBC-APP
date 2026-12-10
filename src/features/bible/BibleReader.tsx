import React, { useEffect, useRef, useState } from 'react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useHeaderSearch } from '../../components/HeaderSearch';
import { swipeDirection } from '../../utils/swipeNavigation';
import { BookOpen, ChevronLeft, ChevronRight, Copy, Eraser, X, FileInput, FolderPlus, GraduationCap, Image as ImageIcon, LibraryBig, NotebookPen, Share2, Tags } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { copyWithFeedback } from '../../services/clipboard';
import { loadBible } from './data';
import { makeVerseCard, shareVerseImage, shareVerseText } from './share';
import ReadingPlans from './ReadingPlans';
import BibleBookPicker from './BibleBookPicker';
import { BibleTopics, VerseStudy } from './VerseStudy';
import { loadNotedVerses } from './studyAssets';
import { bilingualVerse, loadBibleMarks, syncBibleMark, syncSavedBibleVerse, type BibleOpenRequest } from './notifications';
import { isEmptyMark, mergeRemoteMarks, type DirtyMarks, type LocalMark } from './markSync';
import {
  adjacentChapter, bibleVersions, chapterVerses, firstVerse, parseReference, referenceKey,
  referenceLabel, searchBible, suggestBooks, bookName, type BibleText, type VerseRef,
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
  const [passageTitle, setPassageTitle] = useState('');
  const [query, setQuery] = useState('');
  // Search lives in the top bar (the app's one search bar), per screen: Bible text, Topics, or My Study.
  const [topicQuery, setTopicQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [collection, setCollection] = useState('');
  const [openVerse, setOpenVerse] = useState<string | null>(null);
  // Verse actions sheet (Marius, Dec 10): one-tap highlight dots and an icon grid; Note, Tags, Collection and Study open only when tapped.
  // Verse gestures (Marius, Dec 10): tap opens the actions sheet right away; hold starts selecting verses,
  // then taps add or remove verses, and a bar highlights, copies or shares them all at once.
  const [picked, setPicked] = useState<number[]>([]);
  const picking = picked.length > 0;
  useEffect(() => { setPicked([]); }, [reading.position.book, reading.position.chapter, reading.version]);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<{ x: number; y: number; held: boolean } | null>(null);
  const [verseTool, setVerseTool] = useState<'note' | 'tags' | 'collection' | 'study' | null>(null);
  // Verses with a Scofield note get a small marker so readers know where commentary exists (Marius, Dec 10).
  const [notedVerses, setNotedVerses] = useState<Set<number>>(() => new Set());
  useEffect(() => {
    let active = true;
    setNotedVerses(new Set());
    loadNotedVerses(reading.position.book, reading.position.chapter).then(found => { if (active) setNotedVerses(found); }).catch(() => undefined);
    return () => { active = false; };
  }, [reading.position.book, reading.position.chapter]);
  useEffect(() => {
    setVerseTool(null);
    if (openVerse) document.getElementById(`bible-verse-${openVerse}`)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [openVerse]);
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
      try {
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
        localStorage.setItem(`qnlbc-bible-read:${userId}`, day);
        // Reading days for Profile's Streak (kept to the last 400).
        const days: string[] = JSON.parse(localStorage.getItem(`qnlbc-bible-days:${userId}`) || '[]');
        if (days.at(-1) !== day) localStorage.setItem(`qnlbc-bible-days:${userId}`, JSON.stringify([...days, day].slice(-400)));
      } catch { /* storage unavailable */ }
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
    setQuery('');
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
    setQuery('');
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
    // Bookmark and highlight are one thing now (Marius, Dec 10): older bookmark-only verses count as highlights.
    if (filter === 'highlights' || filter === 'bookmarks') return item.color || item.bookmark;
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
    setMode(returnTo); setReturnTo(null); setOpenVerse(null); setQuery('');
    requestAnimationFrame(() => window.scrollTo({ top }));
  }
  useBackLayer(mode === 'Reader' && !!returnTo, backToTool);
  const chapterSwipe = useRef<{ x: number; y: number; time: number } | null>(null);
  const typed = React.useDeferredValue(query).trim();
  const typedRef = typed ? parseReference(typed) : null;
  const typedRefFound = !!typedRef && chapterVerses(canonical, typedRef).some(([number]) => number === typedRef.verse);
  // Book suggestions while typing, so hard-to-spell books can be tapped instead of spelled (Marius, Dec 10).
  const bookHints = mode === 'Reader' && typed && !typedRefFound ? suggestBooks(typed).filter(hint => canonical?.books[hint.book]?.[hint.chapter]) : [];
  // Keyword results show as you type (2+ letters); a reference like "Juan 3:16" offers to open it instead.
  const submitted = mode === 'Reader' && !typedRef && typed.length >= 2 ? typed : '';
  const results = React.useMemo(() => bible && submitted ? searchBible(bible, submitted) : [], [bible, submitted]);
  useHeaderSearch(mode === 'Reader' ? { value: query, onChange: setQuery, placeholder: 'Juan 3:16 or keyword', label: 'Search Bible' }
    : mode === 'Topics' ? { value: topicQuery, onChange: setTopicQuery, placeholder: 'Search topics, e.g. faith, Abraham', label: 'Search topics' }
    : mode === 'My Study' ? { value: collection, onChange: setCollection, placeholder: 'Search notes, tags, collections', label: 'Search My Study' }
    : null);
  const activeRef = referenceKey(ref);
  function highlightWith(position: VerseRef, color: Mark['color'] | undefined) {
    mark(position, { color, bookmark: false });
  }
  useBackLayer(mode === 'Reader' && picking, () => setPicked([]));
  const pickedSorted = [...picked].sort((a, b) => a - b);
  // "Juan 3:16-18, 20 (ADB)": consecutive verses join into ranges.
  const pickedCaption = (() => {
    const parts: string[] = [];
    for (let i = 0; i < pickedSorted.length; i++) {
      let end = i;
      while (pickedSorted[end + 1] === pickedSorted[end] + 1) end++;
      parts.push(end > i ? `${pickedSorted[i]}-${pickedSorted[end]}` : `${pickedSorted[i]}`);
      i = end;
    }
    return `${referenceLabel({ ...ref, verse: 1 }, version.language).replace(/:\d+$/, '')}:${parts.join(', ')} (${version.shortLabel})`;
  })();
  const pickedQuote = pickedSorted.length ? `${pickedSorted.map(number => pickedSorted.length > 1 ? `${number} ${primaryText.get(number) ?? ''}` : primaryText.get(number) ?? '').join('\n')}\n— ${pickedCaption}` : '';
  const highlightPicked = (color: Mark['color'] | undefined) => { for (const number of pickedSorted) highlightWith({ ...ref, verse: number }, color); setPicked([]); };
  const shownColor = (item?: Mark) => item?.color ?? (item?.bookmark ? 'yellow' : undefined);
  const sheetNumber = mode === 'Reader' && openVerse ? Number(openVerse.split('.').pop()) : 0;
  const sheetPosition = sheetNumber && referenceKey({ ...ref, verse: sheetNumber }) === openVerse ? { ...ref, verse: sheetNumber } : null;
  const sheetMark = openVerse ? reading.marks[openVerse] : undefined;
  const sheetText = sheetPosition ? primaryText.get(sheetNumber) : undefined;
  const sheetCaption = sheetPosition ? `${referenceLabel(sheetPosition, version.language)} (${version.shortLabel})` : '';
  const sheetQuote = sheetText ? `${sheetText}\n— ${sheetCaption}` : '';
  const sheetImageKey = openVerse ? `${version.id}:${openVerse}` : '';
  const verseTile = 'relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 aria-pressed:bg-blue-50 aria-pressed:text-blue-700 dark:hover:bg-slate-800 dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-200';
  const dotFill: Record<string, string> = { yellow: 'bg-amber-300', green: 'bg-emerald-400', pink: 'bg-pink-400', blue: 'bg-sky-400' };
  const toolMode = mode !== 'Reader' ? mode : returnTo;
  const chapterLabel = referenceLabel(ref, version.language).replace(/:\d+$/, '');
  const versionChip = `${field} font-semibold`;
  const theme = reading.theme === 'light' ? 'bg-white text-slate-950' : reading.theme === 'dark' ? 'bg-slate-950 text-slate-100' : '';

  return <div className="space-y-4" aria-label="Bible">
    {(mode === 'Reader' || !onExitTool) && <header className="flex min-w-0 items-center justify-between gap-2" aria-label="Bible controls">
      {/* Back lives in the top bar (a chevron by the title). It returns to the tool a verse came from, then to Profile. */}
      {!onExitTool && mode !== 'Reader' && <button type="button" className="ui-back" onClick={() => setMode('Reader')}>← Reader</button>}
      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        {mode === 'Reader' && <button type="button" className={action} aria-label="Reading settings" aria-haspopup="dialog" onClick={() => setPanel('tools')}><LibraryBig aria-hidden="true" className="size-4" /></button>}
        {mode === 'Reader' && <select className={versionChip} aria-label="Translation" title={version.label} value={version.id} onChange={event => setReading(current => ({ ...current, version: event.target.value }))}>
          {bibleVersions.map(item => <option key={item.id} value={item.id} aria-label={item.label}>{item.shortLabel}</option>)}
        </select>}
      </div>
    </header>}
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
    <BottomSheet open={!!sheetPosition} light title={sheetCaption || 'Verse'} onClose={() => setOpenVerse(null)}>
      {sheetPosition && openVerse && <div className="space-y-3">
        {sheetText && <p className="line-clamp-2 font-serif text-sm opacity-80">{sheetText}</p>}
        <p className="text-xs text-slate-500 dark:text-slate-400">Tip: hold a verse to select several at once.</p>
        <div className="flex items-center gap-3" role="group" aria-label="Highlight color">
          <button type="button" aria-label="No highlight" aria-pressed={!shownColor(sheetMark)} onClick={() => highlightWith(sheetPosition, undefined)} className="grid size-9 place-items-center rounded-full border-2 border-slate-300 text-slate-400 aria-pressed:border-blue-500 dark:border-slate-600">✕</button>
          {Object.keys(colors).map(color => <button key={color} type="button" aria-label={`Highlight ${color}`} aria-pressed={shownColor(sheetMark) === color} onClick={() => highlightWith(sheetPosition, shownColor(sheetMark) === color ? undefined : color as Mark['color'])} className={`size-9 rounded-full ${dotFill[color]} ring-offset-2 ring-offset-[var(--ui-surface)] aria-pressed:ring-2 aria-pressed:ring-blue-500`} />)}
        </div>
        <div className="grid grid-cols-4 gap-1">
          <button type="button" className={verseTile} disabled={!sheetQuote} aria-label="Share text" onClick={() => void shareVerseText(sheetCaption, sheetQuote).catch(error => {
            if (error?.name !== 'AbortError') setNotice('Could not open sharing. You can still copy the verse.');
          })}><Share2 className="size-5" />Share</button>
          <button type="button" className={verseTile} disabled={!sheetText || preparingImage} aria-label={image?.key === sheetImageKey ? 'Share or download image' : 'Create image card'} onClick={async () => {
            if (!sheetText) return;
            try {
              if (image?.key === sheetImageKey) await shareVerseImage(sheetCaption, image.file);
              else {
                setPreparingImage(true);
                setImage({ key: sheetImageKey, file: await makeVerseCard(sheetCaption, sheetText) });
              }
            } catch { setNotice('Could not share the verse image.'); }
            finally { setPreparingImage(false); }
          }}><ImageIcon className="size-5" />{image?.key === sheetImageKey ? 'Share image' : preparingImage ? 'Preparing…' : 'Image'}</button>
          <button type="button" className={verseTile} aria-pressed={verseTool === 'note'} onClick={() => setVerseTool(tool => tool === 'note' ? null : 'note')}><NotebookPen className="size-5" />Note{sheetMark?.note && <span aria-hidden="true" className="absolute right-3 top-2 size-1.5 rounded-full bg-blue-500" />}</button>
          <button type="button" className={verseTile} aria-pressed={verseTool === 'tags'} onClick={() => setVerseTool(tool => tool === 'tags' ? null : 'tags')}><Tags className="size-5" />Tags{sheetMark?.tags && <span aria-hidden="true" className="absolute right-3 top-2 size-1.5 rounded-full bg-blue-500" />}</button>
          <button type="button" className={verseTile} aria-pressed={verseTool === 'collection'} onClick={() => setVerseTool(tool => tool === 'collection' ? null : 'collection')}><FolderPlus className="size-5" />Collection{!!sheetMark?.collections?.length && <span aria-hidden="true" className="absolute right-3 top-2 size-1.5 rounded-full bg-blue-500" />}</button>
          <button type="button" className={verseTile} aria-pressed={verseTool === 'study'} aria-label="Study tools" onClick={() => setVerseTool(tool => tool === 'study' ? null : 'study')}><GraduationCap className="size-5" />Study{notedVerses.has(sheetNumber) && <span aria-hidden="true" className="absolute right-3 top-2 size-1.5 rounded-full bg-sky-500" />}</button>
          {onInsertVerse && <button type="button" className={verseTile} disabled={!sheetQuote} aria-label="Insert in outline" onClick={() => onInsertVerse(sheetQuote)}><FileInput className="size-5" />Outline</button>}
        </div>
        {verseTool === 'note' && <label className="grid gap-1 text-sm">Verse note<textarea autoFocus className={`${field} py-2`} rows={3} maxLength={8000} value={sheetMark?.note ?? ''} onChange={event => mark(sheetPosition, { note: event.target.value })} /></label>}
        {verseTool === 'tags' && <label className="grid gap-1 text-sm">Tags<input autoFocus className={field} maxLength={250} placeholder="e.g. faith, prayer" value={sheetMark?.tags ?? ''} onChange={event => mark(sheetPosition, { tags: event.target.value })} /></label>}
        {verseTool === 'collection' && <div className="space-y-2">
          <form className="flex items-end gap-2" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const name = String(new FormData(form).get('collection') ?? '').trim();
            if (!name) return;
            mark(sheetPosition, { collections: [...new Set([...(sheetMark?.collections ?? []), name])] });
            form.reset();
          }}><label className="grid min-w-0 flex-1 gap-1 text-sm">Save to collection<input autoFocus className={field} name="collection" maxLength={100} placeholder="Collection name" list="bible-collections" required /></label><button className={action}>Save</button></form>
          <datalist id="bible-collections">{[...new Set(Object.values(reading.marks).flatMap(mark => mark.collections ?? []))].sort().map(name => <option key={name} value={name} />)}</datalist>
          {!!sheetMark?.collections?.length && <div className="flex flex-wrap gap-2" aria-label="Verse collections">{sheetMark.collections.map(name => <button key={name} className={action} type="button" aria-label={`Remove from ${name}`} onClick={() => mark(sheetPosition, { collections: sheetMark.collections?.filter(value => value !== name) })}>{name} ×</button>)}</div>}
        </div>}
        {verseTool === 'study' && <VerseStudy key={openVerse} reference={openVerse} open={target => { setOpenVerse(null); showVerse(target); }} />}
      </div>}
    </BottomSheet>
    {localError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{localError}</p>}
    {syncError && <p role="status" className="text-sm">{syncError} <button type="button" className={action} onClick={() => setSyncAttempt(count => count + 1)}>Retry sync</button></p>}
    {markSyncError && <p role="status" className="text-sm">{markSyncError} <button type="button" className={action} onClick={() => setMarkAttempt(count => count + 1)}>Retry sync</button></p>}
    {toolMode && <div hidden={mode === 'Reader'}>{toolMode === 'Reading Plans' ? <section><h2 className="mb-3 text-lg font-bold">Reading Plans</h2><ReadingPlans userId={userId} language={version.language} onOpen={showVerse} /></section>
      : toolMode === 'Topics' ? <BibleTopics open={showVerse} language={version.language} query={topicQuery} onQueryChange={setTopicQuery} />
      : <section className="space-y-3">
      <h2 className="text-lg font-bold">My Study</h2>
      <div className="grid gap-2">
        <select aria-label="Filter study entries" className={field} value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All entries</option><option value="highlights">Highlights</option><option value="notes">Notes</option><option value="collections">Collections</option>
        </select>
      </div>
      {displayedMarks.length === 0 && <p className="text-sm text-slate-500">No matching study entries.</p>}
      {displayedMarks.map(item => <button key={referenceKey(item.ref)} type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => showVerse(item.ref)}>
        <span className="block font-semibold">{referenceLabel(item.ref, version.language)}</span>
        {item.note && <span className="block whitespace-pre-wrap text-sm">{item.note}</span>}
        {[item.tags, ...(item.collections ?? [])].some(Boolean) && <span className="block text-xs text-slate-500 dark:text-slate-400">{[item.tags, ...(item.collections ?? [])].filter(Boolean).join(' · ')}</span>}
      </button>)}
    </section>}</div>}
    {mode === 'Reader' && <>
      {!!bookHints.length && <nav aria-label="Book suggestions" className="flex flex-wrap gap-2">
        {bookHints.map(hint => <button key={hint.book} type="button" className={action} onClick={() => { setQuery(''); showVerse(hint); }}>{hint.label === 'verse' ? referenceLabel(hint, version.language) : hint.label === 'chapter' ? referenceLabel(hint, version.language).replace(/:\d+$/, '') : bookName(hint.book, version.language)}</button>)}
      </nav>}
      {typedRef && !bookHints.length && (typedRefFound
        ? <button type="button" className="ui-primary w-full" onClick={() => showVerse(typedRef)}>Open {referenceLabel(typedRef, version.language)}</button>
        : <p role="status" className="text-sm">That verse could not be found. Check the book, chapter, and verse.</p>)}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {loadError && <div role="alert"><p>{loadError}</p><button className={action} type="button" onClick={() => setRetry(count => count + 1)}>Retry</button></div>}
      {!bible && !loadError && <p role="status">Loading Bible text…</p>}
      {submitted ? <section className="space-y-2">
        <h2 className="font-bold">Search results for “{submitted}”</h2>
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
          return <article id={`bible-verse-${id}`} key={id} data-current-verse={activeRef === id || undefined} className={`scroll-mt-20 rounded-lg ${shownColor(item) ? colors[shownColor(item)!] : ''}`}>
            <button type="button" className={`block w-full select-none rounded-lg px-2 py-1 text-left ${picked.includes(number) ? 'ring-2 ring-inset ring-blue-500 bg-blue-500/10' : (activeRef === id && number !== 1 && !picking) || openVerse === id ? 'ring-1 ring-inset ring-blue-500/60' : ''}`} aria-expanded={openVerse === id} aria-pressed={picking ? picked.includes(number) : undefined} style={{ WebkitTouchCallout: 'none' }}
              onContextMenu={event => event.preventDefault()}
              onPointerDown={event => {
                press.current = { x: event.clientX, y: event.clientY, held: false };
                if (holdTimer.current) clearTimeout(holdTimer.current);
                holdTimer.current = setTimeout(() => {
                  if (!press.current) return;
                  press.current.held = true;
                  navigator.vibrate?.(15);
                  setOpenVerse(null);
                  setPicked(current => current.includes(number) ? current : [...current, number]);
                }, 500);
              }}
              onPointerMove={event => {
                const start = press.current;
                if (start && !start.held && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10 && holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
              }}
              onPointerUp={() => { if (holdTimer.current) clearTimeout(holdTimer.current); holdTimer.current = null; }}
              onPointerCancel={() => { if (holdTimer.current) clearTimeout(holdTimer.current); holdTimer.current = null; press.current = null; }}
              onClick={() => {
                if (press.current?.held) { press.current = null; return; }
                press.current = null;
                if (picking) { setPicked(current => current.includes(number) ? current.filter(value => value !== number) : [...current, number]); return; }
                setReading(current => ({ ...current, position }));
                setOpenVerse(current => current === id ? null : id);
              }}>
              <span className={`grid gap-2 font-serif ${reading.parallel ? 'sm:grid-cols-2' : ''}`} style={{ fontSize: reading.size, lineHeight: reading.spacing }}>
                <span>{number === 1 && !reading.parallel && <span aria-hidden="true" className="float-left mr-2 text-4xl leading-none opacity-65">{ref.chapter}</span>}<sup className={`mr-1.5 font-sans text-xs opacity-75 ${number === 1 && !reading.parallel ? 'sr-only' : ''}`}>{number}</sup>{text ?? '—'}{notedVerses.has(number) && <span role="img" aria-label="Has Scofield note" title="Has Scofield note" className="ml-1 inline-block size-1.5 -translate-y-1.5 rounded-full bg-sky-500 align-middle" />}</span>
                {reading.parallel && otherVersion && <span className="border-s border-slate-400/35 ps-3">{secondaryText.get(number) ?? '—'}</span>}
              </span>
            </button>
          </article>;
        })}
      </section>}
      {!submitted && canonical && picking && <div role="toolbar" aria-label="Selected verses" className="bible-chapter-nav" data-no-swipe>
        <button type="button" className={action} aria-label="Clear selection" onClick={() => setPicked([])}><X aria-hidden="true" className="size-5" /></button>
        <span className="shrink-0 pl-1 pr-2 text-sm font-semibold" aria-live="polite">{picked.length}</span>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          {Object.keys(colors).map(color => <button key={color} type="button" aria-label={`Highlight selected ${color}`} onClick={() => highlightPicked(color as Mark['color'])} className={`size-6 shrink-0 rounded-full ${dotFill[color]}`} />)}
          <button type="button" aria-label="Remove highlight from selected" onClick={() => highlightPicked(undefined)} className="grid size-8 shrink-0 place-items-center rounded-full text-slate-400"><Eraser aria-hidden="true" className="size-4" /></button>
        </div>
        <button type="button" className={action} aria-label="Copy selected verses" onClick={() => { void copyWithFeedback(pickedQuote, picked.length > 1 ? 'Verses copied.' : 'Verse copied.'); setPicked([]); }}><Copy aria-hidden="true" className="size-5" /></button>
        <button type="button" className={action} aria-label="Share selected verses" onClick={() => { void shareVerseText(pickedCaption, pickedQuote).catch(error => { if (error?.name !== 'AbortError') setNotice('Could not open sharing. You can still copy the verses.'); }); setPicked([]); }}><Share2 aria-hidden="true" className="size-5" /></button>
      </div>}
      {!submitted && canonical && !picking && <nav aria-label="Chapter navigation" className="bible-chapter-nav" data-no-swipe>
        <button type="button" className={action} aria-label="Previous chapter" disabled={!previous} onClick={() => previous && showVerse(previous)}><ChevronLeft aria-hidden="true" className="size-5" /></button>
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 px-1 text-sm font-semibold" aria-haspopup="dialog" aria-label={`Choose book and chapter, ${chapterLabel}`} onClick={() => setPanel('books')}><BookOpen aria-hidden="true" className="size-4 shrink-0" />{chapterLabel}</button>
        <button type="button" className={action} aria-label="Next chapter" disabled={!next} onClick={() => next && showVerse(next)}><ChevronRight aria-hidden="true" className="size-5" /></button>
      </nav>}
    </>}
  </div>;
}
