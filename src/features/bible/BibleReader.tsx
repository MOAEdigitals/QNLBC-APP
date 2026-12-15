import React, { useEffect, useRef, useState } from 'react';
import { isBackLayerTransitioning, useBackLayer } from '../../hooks/useBackLayer';
import { useHeaderSearch } from '../../components/HeaderSearch';
import { swipeDirection } from '../../utils/swipeNavigation';
import { BookOpen, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ChevronUp, Copy, Eraser, X, LibraryBig, Share2 } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { copyWithFeedback } from '../../services/clipboard';
import { loadBible, loadHeadings, type BibleHeadings } from './data';
import { shareVerseText } from './share';
import ReadingPlans from './ReadingPlans';
import BibleBookPicker from './BibleBookPicker';
import CommentarySettings from './CommentarySettings';
import { BibleTopics, VerseStudy, type StudyView } from './VerseStudy';
import { bilingualVerse, loadBibleMarks, syncBibleMark, syncSavedBibleVerse, type BibleOpenRequest } from './notifications';
import { bibleVersesReadKey, verseReadingMs } from '../../utils/sundayChecklist';
import { isEmptyMark, mergeRemoteMarks, type DirtyMarks, type LocalMark } from './markSync';
import {
  adjacentChapter, bibleVersions, chapterVerses, firstVerse, parseReference, referenceKey,
  referenceLabel, searchBible, suggestBooks, bookName, type BibleText, type VerseRef,
} from './model';

const field = 'min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900';
const action = 'ui-secondary inline-flex min-h-11 min-w-11 items-center justify-center gap-2 disabled:opacity-50';
// Highlight colours and look follow the reference Bible app Marius showed (Dec 12): bright yellow, green, blue (and our pink),
// a see-through wash behind the words line by line, and the verse number in a small box of the same colour.
// The keys are stored in saved marks, so they stay the same.
const colors = {
  yellow: 'bible-hl-yellow bg-[#cbc90b]/35',
  green: 'bible-hl-green bg-[#51cc65]/30',
  blue: 'bible-hl-blue bg-[#0eaacb]/30',
  pink: 'bible-hl-pink bg-[#e0559f]/30',
};
const headerBottom = () => Math.max(0, document.querySelector<HTMLElement>('[data-app-header]')?.getBoundingClientRect().bottom ?? 0);
const chipFill: Record<string, string> = { yellow: 'bg-[#cbc90b]/60', green: 'bg-[#51cc65]/55', blue: 'bg-[#0eaacb]/55', pink: 'bg-[#e0559f]/55' };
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
export type BibleMode = typeof modes[number];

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

/** Opens a Bible screen other than the reader, such as My Study (Profile's Verses number). */
export type BibleModeRequest = { mode: 'My Study' | 'Topics' | 'Reading Plans' };

export default function BibleReader({ userId, readOnly = false, openRequest, onRequestHandled, modeRequest, onModeHandled, onExitTool, onModeChange }: {
  userId: string; isAdmin?: boolean; readOnly?: boolean; openRequest?: BibleOpenRequest | null; onRequestHandled?: () => void; modeRequest?: BibleModeRequest | null; onModeHandled?: () => void;
  /** Bible tools open from Profile tiles; leaving one returns to Profile, not to the reader. */
  onExitTool?: () => void;
  /** The screen shown (Reader, My Study, Topics, Reading Plans), so the top bar can name the tool that was tapped. */
  onModeChange?: (mode: BibleMode) => void;
}) {
  const key = `qnlbc-bible-study:${userId}`;
  // Opening the Bible always starts at the very top of the chapter page (Marius, Dec 13), not where reading stopped.
  const [reading, setReading] = useState(() => { const saved = readStudy(key); return { ...saved, position: { ...saved.position, verse: 1 } }; });
  const [mode, setMode] = useState<typeof modes[number]>('Reader');
  // The top bar shows "< My Study", "< Topics" and so on, not "< Bible" (Marius, Dec 11).
  useEffect(() => { onModeChange?.(mode); }, [mode, onModeChange]);
  // The tool (Topics, Reading Plans, My Study) a verse was opened from. Back returns to it as it was left.
  const [returnTo, setReturnTo] = useState<Exclude<typeof modes[number], 'Reader'> | null>(null);
  const toolScroll = useRef(0);
  const [panel, setPanel] = useState<'tools' | 'books' | null>(null);
  const [passageTitle, setPassageTitle] = useState('');
  const [query, setQuery] = useState('');
  // Search lives in the top bar (the app's one search bar), per screen: Bible text, Topics, or My Study.
  const [topicQuery, setTopicQuery] = useState('');
  const [collection, setCollection] = useState('');
  const [openVerse, setOpenVerse] = useState<string | null>(null);
  // Verse actions sheet (Marius, Dec 10): one-tap highlight dots and an icon grid; Share and Study open only when tapped.
  // Per-verse notes and Send to Outline were removed (Marius, Dec 11); notes already saved stay in the data and show read-only under a highlighted verse in My Study.
  // Verse taps (Marius, Dec 11, after a reference app): a tap selects the verse with a dotted underline and opens the
  // action bar at the bottom; more taps add verses, and tapping a selected verse again removes it.
  const [picked, setPicked] = useState<number[]>([]);
  const picking = picked.length > 0;
  useEffect(() => { setPicked([]); }, [reading.position.book, reading.position.chapter, reading.version]);
  const studyNext = useRef(false);
  // A verse opened from Study (a cross-reference or a commentary link) remembers where it came from, so Back returns
  // to that verse with Study open, the same sections expanded and the same scroll (Marius, Dec 10). Taps can chain.
  const studyTrail = useRef<{ position: VerseRef; verse: string; scrollY: number; view: StudyView }[]>([]);
  const [studyDepth, setStudyDepth] = useState(0);
  const restoring = useRef<{ scrollY: number; view: StudyView } | null>(null);
  const [studyView, setStudyView] = useState<StudyView | undefined>();
  useEffect(() => {
    const back = restoring.current;
    restoring.current = null;
    studyNext.current = false;
    if (!back) setStudyView(undefined);
    // Opening Study leaves the page where it is: the text behind the sheet must not move (Marius, Dec 13).
    if (back) requestAnimationFrame(() => window.scrollTo({ top: back.scrollY }));
  }, [openVerse]);
  const [books, setBooks] = useState<Record<string, BibleText>>({});
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const [jump, setJump] = useState<VerseRef | null>(() => reading.position);
  // A verse opened from elsewhere (Topics, My Study, a plan, a notification) glows briefly once it is on screen.
  const flashNext = useRef(false);
  const [flashId, setFlashId] = useState<string | null>(null);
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
  // Profile's Verses number counts verses read (Marius, Dec 14), not only highlighted ones. Verses are read one at a
  // time (Marius, Dec 15): going down the verses on screen, each needs its own reading time from its length (about 4
  // words a second), and the next one only starts counting once the one before it is done. A verse that leaves the
  // screen before its time is up does not count, so scrolling quickly past counts nothing. Kept per account on this device.
  const verseWordsRef = useRef<Map<number, string>>(new Map());
  useEffect(() => {
    if (mode !== 'Reader' || !bible || typeof IntersectionObserver === 'undefined') return;
    const key = bibleVersesReadKey(userId);
    let read: Set<string>;
    try { read = new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { read = new Set(); }
    const save = (id: string) => {
      read.add(id);
      try {
        const stored: string[] = JSON.parse(localStorage.getItem(key) || '[]');
        if (!stored.includes(id)) localStorage.setItem(key, JSON.stringify([...stored, id]));
      } catch { /* storage unavailable */ }
    };
    const verseId = (element: Element) => element.id.slice('bible-verse-'.length);
    let rows: Element[] = [];
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const seen = entry.isIntersecting && (entry.intersectionRatio >= 0.5 || entry.intersectionRect.height >= (entry.rootBounds?.height ?? window.innerHeight) * 0.4);
        if (seen) visible.add(entry.target); else visible.delete(entry.target);
      }
    }, { rootMargin: `-${Math.round(headerBottom())}px 0px -10% 0px`, threshold: [0, 0.25, 0.5, 0.75, 1] });
    let current: Element | null = null;
    let progress = 0;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(now - last, 1000);
      last = now;
      if (document.hidden) return;
      // The first verse on screen, top to bottom, that has not been read yet.
      const next = rows.find(element => visible.has(element) && !read.has(verseId(element))) ?? null;
      if (next !== current) { current = next; progress = 0; }
      if (!current) return;
      progress += elapsed;
      const id = verseId(current);
      const text = verseWordsRef.current.get(Number(id.split('.').pop())) ?? current.textContent ?? '';
      if (progress >= verseReadingMs(text)) { save(id); current = null; progress = 0; }
    }, 250);
    const frame = requestAnimationFrame(() => {
      rows = Array.from(document.querySelectorAll('#bible-chapter [id^="bible-verse-"]'));
      rows.forEach(element => observer.observe(element));
    });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.clearInterval(timer); };
  }, [mode, bible, userId, ref.book, ref.chapter, reading.parallel, reading.version]);
  const canonical = books[tagalog?.id ?? ''] ?? bible;
  const primaryVerses = chapterVerses(bible, ref);
  const secondaryVerses = reading.parallel
    ? chapterVerses(books[otherVersion?.id ?? ''], ref) : [];
  const verses = reading.parallel
    ? [...new Set([...primaryVerses, ...secondaryVerses].map(([number]) => number))].sort((a, b) => a - b)
    : primaryVerses.map(([number]) => number);
  const primaryText = new Map(primaryVerses);
  verseWordsRef.current = primaryText;
  const secondaryText = new Map(secondaryVerses);
  // Section headings ("Melchizedek and Abraham") over the verses they introduce, like the reference app (Marius, Dec 13).
  const [headings, setHeadings] = useState<BibleHeadings>({});
  useEffect(() => {
    let active = true;
    setHeadings({});
    void loadHeadings(version.language).then(found => { if (active) setHeadings(found); }, () => undefined);
    return () => { active = false; };
  }, [version.language]);
  const headingsBefore = new Map<number, string[]>();
  for (const [verse, text] of headings[ref.book]?.[String(ref.chapter)] ?? []) headingsBefore.set(verse, [...headingsBefore.get(verse) ?? [], text]);
  const headingRow = (number: number) => headingsBefore.get(number)?.map(text =>
    <h3 key={text} className="bible-heading font-serif text-[1.05em] font-bold italic leading-snug">{text}</h3>);
  const previous = canonical ? adjacentChapter(canonical, ref, -1) : null;
  const next = canonical ? adjacentChapter(canonical, ref, 1) : null;
  function showVerse(position: VerseRef, title = '') {
    if (mode !== 'Reader') { setReturnTo(mode); toolScroll.current = window.scrollY; }
    setReading(current => ({ ...current, position }));
    setQuery('');
    setPassageTitle(title);
    setOpenVerse(null);
    setMode('Reader');
    flashNext.current = position.verse > 1;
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
    flashNext.current = openRequest.ref.verse > 1;
    setJump(openRequest.ref);
    onRequestHandled?.();
  }, [openRequest, onRequestHandled]);
  useEffect(() => {
    if (!modeRequest) return;
    setReturnTo(null);
    setMode(modeRequest.mode);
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
    }, () => { if (active) setMarkSyncError('Your highlights are saved on this device. They will sync to your other devices when you reconnect.'); });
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
        setMarkSyncError('Your highlights are saved on this device. They will sync to your other devices when you reconnect.');
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [readOnly, marksPulled, reading.dirtyMarks, reading.marks, userId, markAttempt]);
  // Room under the last verse, so a verse near the end of a chapter can still be scrolled to the top of the screen.
  const tailRoom = useRef<HTMLDivElement>(null);
  const pin = useRef<() => void>(() => undefined);
  const inReader = useRef(mode === 'Reader');
  inReader.current = mode === 'Reader';
  useEffect(() => () => pin.current(), []);
  useEffect(() => {
    if (!jump || !bible || mode !== 'Reader') return;
    const frame = requestAnimationFrame(() => {
      const id = referenceKey(jump);
      // A chapter opens at the very top of the page (Marius, Dec 13: "sa pinaka taas", not just at verse 1). Only a
      // verse reference (Topics, My Study, search, a cross-reference, a link) opens at that verse, at the top of the
      // screen just under the app header. It stays there while the page settles (fonts, a parallel text or headings
      // arriving late), until the reader touches the page.
      const target = () => jump.verse === 1 ? document.getElementById('bible-chapter') : document.getElementById(`bible-verse-${id}`) ?? document.getElementById('bible-chapter');
      const align = () => {
        const verse = target();
        // A heading over the verse belongs to it, so it shows too.
        const element = verse?.previousElementSibling?.classList.contains('bible-heading-group') ? verse.previousElementSibling : verse;
        const room = tailRoom.current;
        if (!element) return;
        const top = jump.verse === 1 ? 0 : element.getBoundingClientRect().top + window.scrollY - headerBottom() - 8;
        if (room) {
          const without = document.documentElement.scrollHeight - room.offsetHeight;
          room.style.height = `${jump.verse === 1 ? 0 : Math.max(0, Math.ceil(top + window.innerHeight - without))}px`;
        }
        window.scrollTo({ top: Math.max(0, top) });
      };
      pin.current();
      align();
      const chapter = document.getElementById('bible-chapter');
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => align());
      if (chapter) observer?.observe(chapter);
      // Leaving a Topics (or Reading Plans) page drops its Back step, and the browser then puts back the scroll that
      // page had, often the very top (Marius, Dec 14: John 3:16 from Salvation opened at verse 1). Any scroll that
      // the reader did not make while the verse is pinned is put right again.
      const settle = () => { if (inReader.current) align(); else stop(); };
      const stop = () => {
        observer?.disconnect();
        window.clearTimeout(timer);
        for (const name of ['touchstart', 'wheel', 'keydown', 'mousedown'] as const) window.removeEventListener(name, stop);
        window.removeEventListener('scroll', settle);
        pin.current = () => undefined;
      };
      const timer = window.setTimeout(stop, 2500);
      for (const name of ['touchstart', 'wheel', 'keydown', 'mousedown'] as const) window.addEventListener(name, stop, { passive: true });
      window.addEventListener('scroll', settle, { passive: true });
      pin.current = stop;
      if (flashNext.current) setFlashId(id);
      flashNext.current = false;
      setJump(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, bible, mode]);
  useEffect(() => {
    if (!flashId) return;
    const timer = window.setTimeout(() => setFlashId(null), 1800);
    return () => window.clearTimeout(timer);
  }, [flashId]);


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
    // Tags and Collections are gone from the app (Marius, Dec 10); old ones stay in the data but are not shown.
    const searchable = [referenceLabel(item.ref), referenceLabel(item.ref, 'tl'), item.note].join(' ').toLowerCase();
    if (!searchable.includes(collection.trim().toLowerCase())) return false;
    // My Study is the list of highlighted verses (Marius, Dec 11). Bookmark and highlight are one thing (Dec 10),
    // so older bookmark-only verses count as highlights. Old note-only verses stay in the data but are not listed.
    return item.bookmark || item.color;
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
  function openFromStudy(target: VerseRef, view: StudyView) {
    if (!openVerse) return;
    studyTrail.current.push({ position: reading.position, verse: openVerse, scrollY: window.scrollY, view });
    showVerse(target);
    // Closing the verse sheet steps its own history entry back first; add the return entry only after that.
    const arm = () => isBackLayerTransitioning() ? requestAnimationFrame(arm) : setStudyDepth(studyTrail.current.length);
    requestAnimationFrame(arm);
  }
  function backToStudy() {
    const last = studyTrail.current.pop();
    setStudyDepth(studyTrail.current.length);
    if (!last) return;
    restoring.current = { scrollY: last.scrollY, view: last.view };
    setReading(current => ({ ...current, position: last.position }));
    setPassageTitle('');
    setStudyView(last.view);
    setOpenVerse(last.verse);
  }
  useBackLayer(mode === 'Reader' && studyDepth > 0, backToStudy);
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
    : mode === 'My Study' ? { value: collection, onChange: setCollection, placeholder: 'Search saved verses', label: 'Search My Study' }
    : null);
  const activeRef = referenceKey(ref);
  function highlightWith(position: VerseRef, color: Mark['color'] | undefined) {
    mark(position, { color, bookmark: false });
  }
  useBackLayer(mode === 'Reader' && picking, () => setPicked([]));
  const pickedSorted = [...picked].sort((a, b) => a - b);
  // "Juan 3:16-18, 20 (ADB)": consecutive verses join into ranges.
  const captionFor = (numbers: number[]) => {
    const parts: string[] = [];
    for (let i = 0; i < numbers.length; i++) {
      let end = i;
      while (numbers[end + 1] === numbers[end] + 1) end++;
      parts.push(end > i ? `${numbers[i]}-${numbers[end]}` : `${numbers[i]}`);
      i = end;
    }
    return `${referenceLabel({ ...ref, verse: 1 }, version.language).replace(/:\d+$/, '')}:${parts.join(', ')} (${version.shortLabel})`;
  };
  const quoteFor = (numbers: number[]) => numbers.length ? `${numbers.map(number => numbers.length > 1 ? `${number} ${primaryText.get(number) ?? ''}` : primaryText.get(number) ?? '').join('\n')}\n— ${captionFor(numbers)}` : '';
  const pickedCaption = captionFor(pickedSorted);
  // The dotted underline fades in and out instead of popping (Marius, Dec 11: smooth motion everywhere).
  const lineFor = (on: boolean) => `underline decoration-dotted decoration-2 underline-offset-[0.3em] transition-[text-decoration-color] duration-200 ${on ? 'decoration-current' : 'decoration-transparent'}`;
  const actionTile = 'flex min-h-14 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 text-[11px] font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700';
  const barSwipe = useRef<number | null>(null);
  const [barLift, setBarLift] = useState(0);
  const [barDragging, setBarDragging] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  // Height of the selected verse's text in the drag preview, measured once a drag starts.
  const previewText = useRef<HTMLParagraphElement>(null);
  const [previewHeight, setPreviewHeight] = useState(0);
  // How much of the screen the dragged sheet covered when it was let go, so Study continues from there.
  const [studyRise, setStudyRise] = useState<number | undefined>();
  // When the selection clears, the sheet stays a moment (showing the last reference) so it can slide down smoothly.
  const [barExit, setBarExit] = useState<string | null>(null);
  const lastCaption = useRef('');
  // Switch to the leaving state in the same render the selection clears. Waiting for an effect left one frame with
  // no sheet, so it vanished, rose again and then slid down (Marius, Dec 12: "parang nag-glitch").
  const [wasPicking, setWasPicking] = useState(picking);
  if (wasPicking !== picking) {
    setWasPicking(picking);
    setBarExit(!picking && lastCaption.current ? lastCaption.current : null);
  }
  if (picking) lastCaption.current = pickedCaption;
  useEffect(() => {
    if (barExit === null) return;
    const timer = window.setTimeout(() => setBarExit(null), 300);
    return () => window.clearTimeout(timer);
  }, [barExit]);
  function openStudy() {
    if (!pickedSorted.length) return;
    studyNext.current = true;
    setStudyView(undefined);
    setOpenVerse(referenceKey({ ...ref, verse: pickedSorted[0] }));
  }
  function toggleVerse(number: number) {
    setReading(current => ({ ...current, position: { ...ref, verse: number } }));
    setPicked(current => current.includes(number) ? current.filter(value => value !== number) : [...current, number]);
  }
  const highlightPicked = (color: Mark['color'] | undefined) => { for (const number of pickedSorted) highlightWith({ ...ref, verse: number }, color); setPicked([]); };
  // Colours, Save, Copy and Share: one row, the same in the collapsed verse sheet and in Study (Marius, Dec 13).
  // In the collapsed sheet an action also ends the selection; in Study the sheet stays open.
  const actionRow = (numbers: number[], live: boolean, closeAfter: boolean) => {
    const done = () => { if (closeAfter) setPicked([]); };
    const markOf = (number: number) => reading.marks[referenceKey({ ...ref, verse: number })];
    const allSaved = live && numbers.length > 0 && numbers.every(number => shownColor(markOf(number)));
    const highlight = (color: Mark['color'] | undefined) => { for (const number of numbers) highlightWith({ ...ref, verse: number }, color); done(); };
    const caption = captionFor(numbers), quote = quoteFor(numbers);
    const tile = (label: string, text: string, icon: React.ReactNode, onClick: () => void, pressed?: boolean) =>
      <button type="button" className={actionTile} aria-label={label} aria-pressed={pressed} tabIndex={live ? undefined : -1} onClick={onClick}>{icon}{text}</button>;
    return <div className="flex items-stretch gap-1.5">
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-2 dark:bg-slate-800">
        {Object.keys(colors).map(color => <button key={color} type="button" tabIndex={live ? undefined : -1} aria-label={`Highlight selected ${color}`} aria-pressed={!closeAfter && numbers.every(number => shownColor(markOf(number)) === color)} onClick={() => highlight(color as Mark['color'])} className={`size-8 shrink-0 rounded-full ring-offset-2 ring-offset-slate-100 transition-transform duration-150 active:scale-90 aria-pressed:ring-2 aria-pressed:ring-blue-500 dark:ring-offset-slate-800 ${dotFill[color]}`} />)}
        {live && numbers.some(number => shownColor(markOf(number))) && <button type="button" aria-label="Remove highlight from selected" onClick={() => highlight(undefined)} className="grid size-7 shrink-0 place-items-center rounded-full text-slate-500"><Eraser aria-hidden="true" className="size-4" /></button>}
      </div>
      {/* Save = bookmark into My Study (a saved verse shows highlighted, as bookmark and highlight are one). */}
      {tile(allSaved ? 'Remove selected from saved' : 'Save selected verses', allSaved ? 'Saved' : 'Save',
        allSaved ? <BookmarkCheck aria-hidden="true" className="size-5 fill-current" /> : <Bookmark aria-hidden="true" className="size-5" />,
        () => { for (const number of numbers) mark({ ...ref, verse: number }, allSaved ? { color: undefined, bookmark: false } : shownColor(markOf(number)) ? {} : { bookmark: true }); }, allSaved)}
      {tile('Copy selected verses', 'Copy', <Copy aria-hidden="true" className="size-5" />, () => { void copyWithFeedback(quote, numbers.length > 1 ? 'Verses copied.' : 'Verse copied.'); done(); })}
      {tile('Share selected verses', 'Share', <Share2 aria-hidden="true" className="size-5" />, () => { void shareVerseText(caption, quote).catch(error => { if (error?.name !== 'AbortError') setNotice('Could not open sharing. You can still copy the verses.'); }); done(); })}
    </div>;
  };
  const shownColor = (item?: Mark) => item?.color ?? (item?.bookmark ? 'yellow' : undefined);
  const sheetNumber = mode === 'Reader' && openVerse ? Number(openVerse.split('.').pop()) : 0;
  const sheetPosition = sheetNumber && referenceKey({ ...ref, verse: sheetNumber }) === openVerse ? { ...ref, verse: sheetNumber } : null;
  // Study works on the whole selection it was opened from, or on the one verse a Study link opened.
  const sheetNumbers = sheetNumber && picked.includes(sheetNumber) ? pickedSorted : [sheetNumber];
  const dotFill: Record<string, string> = { yellow: 'bg-[#cbc90b]', green: 'bg-[#51cc65]', blue: 'bg-[#0eaacb]', pink: 'bg-[#e0559f]' };
  const toolMode = mode !== 'Reader' ? mode : returnTo;
  const chapterLabel = referenceLabel(ref, version.language).replace(/:\d+$/, '');
  const versionChip = `${field} font-semibold`;
  const chapterShown = mode === 'Reader' && !!bible && !submitted;
  const readerControls = <div className="flex shrink-0 items-center gap-1.5" aria-label={chapterShown ? 'Bible controls' : undefined} role={chapterShown ? 'group' : undefined}>
    <button type="button" className={action} aria-label="Reading settings" aria-haspopup="dialog" onClick={() => setPanel('tools')}><LibraryBig aria-hidden="true" className="size-4" /></button>
    <select className={versionChip} aria-label="Translation" title={version.label} value={version.id} onChange={event => setReading(current => ({ ...current, version: event.target.value }))}>
      {bibleVersions.map(item => <option key={item.id} value={item.id} aria-label={item.label}>{item.shortLabel}</option>)}
    </select>
  </div>;
  const theme = reading.theme === 'light' ? 'bg-white text-slate-950' : reading.theme === 'dark' ? 'bg-slate-950 text-slate-100' : '';

  return <div className="space-y-4" aria-label="Bible">
    {/* While a chapter is on screen, its title shares one row with these controls (Marius, Dec 11: no empty header row). */}
    {((mode === 'Reader' && !chapterShown) || (!onExitTool && mode !== 'Reader')) && <header className="flex min-w-0 items-center justify-between gap-2" aria-label="Bible controls">
      {/* Back lives in the top bar (a chevron by the title). It returns to the tool a verse came from, then to Profile. */}
      {!onExitTool && mode !== 'Reader' && <button type="button" className="ui-back" onClick={() => setMode('Reader')}>← Reader</button>}
      {mode === 'Reader' && <div className="ml-auto">{readerControls}</div>}
    </header>}
    {/* My Study, Topics and Reading Plans open from Profile tiles; this sheet keeps the reading settings. */}
    <BottomSheet open={panel === 'tools'} swipeAnywhere title="Reading settings" onClose={() => setPanel(null)}>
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
      {/* Commentary choices live here, next to the other reading settings (Marius, Dec 11); they were in Settings before. */}
      <section className="mt-5 space-y-2" aria-labelledby="reading-commentary">
        <h3 id="reading-commentary" className="text-sm font-semibold">Commentary</h3>
        {panel === 'tools' && <CommentarySettings key={userId} userId={userId} />}
      </section>
    </BottomSheet>
    <BottomSheet open={panel === 'books'} swipeAnywhere title="Books" onClose={() => setPanel(null)}>
      {panel === 'books' && canonical && <BibleBookPicker bible={canonical} position={ref} language={version.language} onOpen={position => { setPanel(null); showVerse(position); }} />}
    </BottomSheet>
    {/* Study keeps the verse sheet's layout (Marius, Dec 13): same title row and action row, the verse text above it
        and the study notes below. */}
    <BottomSheet open={!!sheetPosition} light tall compact swipeAnywhere riseFrom={studyRise} title={sheetPosition ? captionFor(sheetNumbers) : 'Verse'} onClose={() => { setOpenVerse(null); setStudyRise(undefined); }}>
      {sheetPosition && openVerse && <div className="space-y-3">
        <p className="font-serif text-[15px] leading-relaxed opacity-90">{sheetNumbers.map(number => primaryText.get(number)).join(' ')}</p>
        {actionRow(sheetNumbers, true, false)}
        <VerseStudy key={openVerse} reference={openVerse} userId={userId} initialView={studyView} open={openFromStudy} />
      </div>}
    </BottomSheet>
    {localError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{localError}</p>}
    {syncError && <p role="status" className="text-sm">{syncError} <button type="button" className={action} onClick={() => setSyncAttempt(count => count + 1)}>Retry sync</button></p>}
    {markSyncError && <p role="status" className="text-sm">{markSyncError} <button type="button" className={action} onClick={() => setMarkAttempt(count => count + 1)}>Retry sync</button></p>}
    {toolMode && <div hidden={mode === 'Reader'}>{toolMode === 'Reading Plans' ? <ReadingPlans userId={userId} language={version.language} showTitle={!onExitTool} onOpen={showVerse} />
      : toolMode === 'Topics' ? <BibleTopics userId={userId} open={showVerse} language={version.language} bible={bible} visible={mode !== 'Reader'} query={topicQuery} onQueryChange={setTopicQuery} />
      : <section className="space-y-3">
      {!onExitTool && <h2 className="text-lg font-bold">My Study</h2>}
      {displayedMarks.length === 0 && <p className="text-sm text-slate-500">No saved verses yet. Tap a verse and pick a highlight color to save it.</p>}
      {displayedMarks.map(item => <button key={referenceKey(item.ref)} type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => showVerse(item.ref)}>
        <span className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${dotFill[shownColor(item) ?? 'yellow']}`} />{referenceLabel(item.ref, version.language)}</span>
        {(() => { const text = new Map(chapterVerses(bible, item.ref)).get(item.ref.verse); return text && <span className="mt-1 block font-serif text-sm line-clamp-3">{text}</span>; })()}
        {item.note?.trim() && <span className="block whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{item.note}</span>}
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
      }} className={`-mx-2 max-w-3xl scroll-mt-16 rounded-xl px-0 pb-3 sm:mx-auto sm:px-6 ${theme}`}>
        {/* Phones: the reader reaches past the page padding so the text gets nearly the full width (Marius, Dec 15). Wide screens keep their padding. */}
        <div className="flex items-center justify-between gap-2 px-1 pt-1 pb-2 sm:px-2">
          <h2 className="min-w-0 font-serif text-2xl font-semibold">{passageTitle || chapterLabel}</h2>
          {readerControls}
        </div>
        {!primaryText.has(ref.verse) && <p className="py-2 text-sm" role="status">{referenceLabel(ref, version.language)} is not in the main text of {version.shortLabel}.</p>}
        {reading.parallel && otherVersion && !books[otherVersion.id] && <p role="status">Parallel text is unavailable until {otherVersion.shortLabel} has loaded.</p>}
        {/* One small line: "ADB + KJV▾" (Marius, Dec 11). On wide screens each label sits over its column. */}
        {reading.parallel && otherVersion && <div aria-label="Parallel translations" className="flex items-center gap-2 px-1 pb-1 sm:px-2 text-xs font-semibold opacity-80 sm:grid sm:grid-cols-2">
          <span>{version.shortLabel} <span aria-hidden="true" className="sm:hidden">+</span></span>
          <select aria-label="Compare with" value={otherVersion.id} className="min-h-9 w-fit rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900" onChange={event => setReading(current => ({ ...current, parallelVersion: event.target.value }))}>
            {bibleVersions.filter(item => item.id !== version.id).map(item => <option key={item.id} value={item.id} aria-label={item.label}>{item.shortLabel}</option>)}
          </select>
        </div>}
        {/* Each verse starts on its own line with its number in a left column (Marius, Dec 12), under a large chapter number. */}
        {reading.parallel ? verses.map(number => {
          const id = referenceKey({ ...ref, verse: number });
          const item = reading.marks[id];
          const underline = lineFor(picked.includes(number));
          return <React.Fragment key={id}>{headingRow(number) && <div className="bible-heading-group ps-1 pt-3 pb-1">{headingRow(number)}</div>}<article id={`bible-verse-${id}`} data-current-verse={activeRef === id || undefined} data-flash={flashId === id || undefined} className={`bible-verse-row scroll-mt-20 rounded-lg transition-colors duration-300 ${shownColor(item) ? colors[shownColor(item)!] : ''}`}>
            <button type="button" className="flex w-full select-none gap-1.5 rounded-lg px-0.5 py-1 text-left sm:gap-2 sm:px-1" aria-pressed={picked.includes(number)} onClick={() => toggleVerse(number)}>
              <span className="w-5 shrink-0 sm:w-6 pt-[0.35em] text-right font-sans text-xs tabular-nums opacity-60">{number}</span>
              <span className="grid min-w-0 flex-1 gap-2 font-serif sm:grid-cols-2" style={{ fontSize: reading.size, lineHeight: reading.spacing }}>
                <span><span className={underline}>{primaryText.get(number) ?? '—'}</span></span>
                {/* The second translation is in italics so the two verses read apart at a glance (Marius, Dec 14). */}
                {otherVersion && <span className="border-s border-slate-400/35 ps-2.5 italic sm:ps-3"><span className={underline}>{secondaryText.get(number) ?? '—'}</span></span>}
              </span>
            </button>
          </article></React.Fragment>;
        }) : <div className="select-none px-0.5 pb-2 font-serif sm:px-1" style={{ fontSize: reading.size, lineHeight: reading.spacing }}>
          {verses.map(number => {
            const id = referenceKey({ ...ref, verse: number });
            const item = reading.marks[id];
            const color = shownColor(item);
            // The first verse opens with a large chapter number beside it, two lines tall (Marius, Dec 13, like the reference
            // app); every other verse keeps its number on the left. Headings sit above the verse they introduce.
            const first = number === verses[0];
            const text = <span className={`rounded-[3px] box-decoration-clone transition-colors duration-300 ${color ? `${colors[color].split(' ')[1]} py-[0.12em]` : ''} ${lineFor(picked.includes(number))}`}>{primaryText.get(number) ?? '—'}</span>;
            return <React.Fragment key={id}>{headingRow(number) && <div className="bible-heading-group pt-4 pb-1 first:pt-1">{headingRow(number)}</div>}<div id={`bible-verse-${id}`} role="button" tabIndex={0} aria-pressed={picked.includes(number)} data-current-verse={activeRef === id || undefined} data-flash={flashId === id || undefined}
              className={`bible-verse-row flex scroll-mt-20 cursor-pointer gap-2 rounded-md py-0.5 pe-1 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${color ? colors[color].split(' ')[0] : ''}`}
              onClick={() => toggleVerse(number)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleVerse(number); } }}>
              {first
                ? <span className="min-w-0 flex-1 ps-7 sm:ps-8"><span aria-hidden="true" className="bible-drop-cap float-left -ms-7 me-2 sm:-ms-8 font-serif leading-none opacity-60" style={{ fontSize: `${2 * reading.spacing * 0.98}em` }}>{ref.chapter}</span><span className="sr-only">{number} </span>{text}</span>
                : <><span className="flex w-5 shrink-0 justify-end pt-[0.3em] sm:w-6"><span className={`h-fit rounded px-1 font-sans text-[0.6em] leading-[1.6] tabular-nums transition-colors duration-300 ${color ? chipFill[color] : 'opacity-60'}`}>{number}</span></span>
                  <span className="min-w-0 flex-1">{text}</span></>}
            </div></React.Fragment>;
          })}
        </div>}
        <div ref={tailRoom} aria-hidden="true" />
      </section>}
      {/* Verse sheet, modeled on the reference app Marius showed (Dec 12): it slides up over the app's bottom tabs with
          highlight colours, Save, Copy and Share; drag it up for Study, down to close. It slides back down when closed. */}
      {!submitted && canonical && !sheetPosition && (picking || barExit) && (() => {
        const live = picking;
        return <div role={live ? 'toolbar' : undefined} aria-label={live ? 'Selected verses' : undefined} aria-hidden={live ? undefined : true}
          data-leaving={live ? undefined : ''} className="bible-chapter-nav bible-verse-actions" data-no-swipe
          ref={barRef}
          style={live && barLift < 0 ? { transform: `translateY(${-barLift}px)`, transition: barDragging ? 'none' : undefined } : undefined}
          onTouchStart={event => { barSwipe.current = event.touches[0]?.clientY ?? null; setBarDragging(true); setPreviewHeight(previewText.current?.scrollHeight ?? 0); }}
          onTouchMove={event => {
            // The sheet follows the finger: up towards Study, down towards closing.
            const start = barSwipe.current; const y = event.touches[0]?.clientY;
            if (start != null && y != null) setBarLift(Math.max(-220, Math.min(260, start - y)));
          }}
          onTouchEnd={event => {
            const start = barSwipe.current; barSwipe.current = null;
            setBarDragging(false);
            const end = event.changedTouches[0]?.clientY;
            const moved = start != null && end != null ? start - end : 0;
            // Let go after dragging up: Study takes over from exactly where the sheet is, with no jump or second rise.
            if (moved > 50) { setStudyRise(window.innerHeight - (barRef.current?.getBoundingClientRect().top ?? window.innerHeight)); openStudy(); setBarLift(0); }
            else if (moved < -50) { setBarLift(0); setPicked([]); }
            else setBarLift(0);
          }}
          onTouchCancel={() => { barSwipe.current = null; setBarDragging(false); setBarLift(0); }}>
          <span aria-hidden="true" className="mx-auto mt-1 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" />
          <div className="flex items-center gap-2 ps-11">
            <span className="min-w-0 flex-1 truncate text-center text-sm font-semibold" aria-live={live ? 'polite' : undefined}>{live ? pickedCaption : barExit}</span>
            <button type="button" tabIndex={live ? undefined : -1} className="grid size-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Clear selection" onClick={() => setPicked([])}><X aria-hidden="true" className="size-4" /></button>
          </div>
          {/* Dragging up (Marius, Dec 13, picked option 1): the verse opens above the row first, so the row stays right
              under it as in Study, with no empty gap; dragging further fades in a preview of Study below the row. */}
          {live && (() => {
            const lift = Math.max(0, barLift);
            const above = Math.min(lift, previewHeight);
            const motion = barDragging ? 'none' : 'height 280ms cubic-bezier(.22,1,.36,1), opacity 280ms ease-out';
            return <div aria-hidden="true" className="-mx-3 shrink-0 overflow-hidden" style={{ height: above, opacity: Math.min(1, above / 60), transition: motion }}>
              <p ref={previewText} className="px-3 pb-2 font-serif text-[15px] leading-relaxed opacity-90">{pickedSorted.map(number => primaryText.get(number)).join(' ')}</p>
            </div>;
          })()}
          {actionRow(pickedSorted, live, true)}
          {live && (() => {
            const below = Math.max(0, Math.max(0, barLift) - previewHeight);
            return <div aria-hidden="true" className="-mx-3 shrink-0 overflow-hidden" style={{ height: below, opacity: Math.min(1, below / 100), transition: barDragging ? 'none' : 'height 280ms cubic-bezier(.22,1,.36,1), opacity 280ms ease-out' }}>
              <div className="border-t border-slate-200 px-3 pt-3 dark:border-slate-700">
                {['Commentary', 'Hebrew/Greek meaning', 'Cross-references'].map(label => <p key={label} className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300"><ChevronRight className="size-3.5" />{label}</p>)}
              </div>
            </div>;
          })()}
          <button type="button" tabIndex={live ? undefined : -1} className="mx-auto flex items-center gap-1 px-4 pb-0.5 text-[11px] text-slate-500 dark:text-slate-400" aria-label="More: Study this verse" onClick={openStudy}>
            <ChevronUp aria-hidden="true" className="size-3.5" /><span aria-hidden="true">Swipe up for more</span>
          </button>
        </div>;
      })()}
      {!submitted && canonical && !picking && <nav aria-label="Chapter navigation" className="bible-chapter-nav" data-no-swipe>
        <button type="button" className={action} aria-label="Previous chapter" disabled={!previous} onClick={() => previous && showVerse(previous)}><ChevronLeft aria-hidden="true" className="size-5" /></button>
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 px-1 text-sm font-semibold" aria-haspopup="dialog" aria-label={`Choose book and chapter, ${chapterLabel}`} onClick={() => setPanel('books')}><BookOpen aria-hidden="true" className="size-4 shrink-0" />{chapterLabel}</button>
        <button type="button" className={action} aria-label="Next chapter" disabled={!next} onClick={() => next && showVerse(next)}><ChevronRight aria-hidden="true" className="size-5" /></button>
      </nav>}
    </>}
  </div>;
}
