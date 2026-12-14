import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { parseReference, referenceLabel, type BibleText, type VerseRef } from './model';
import { commentariesFor, enabledCommentaries, loadCommentary, loadStrongEntries, loadTopics, loadVerseStudy, type CommentaryId, type CommentaryNote } from './studyAssets';
import { searchTopics, topicChipLabel, topicGroups, topicOutline, topicPassageText, topicReference, topicsByLetter, type Topic, type TopicGroup } from './topics';
import { useBackLayer } from '../../hooks/useBackLayer';
import { BookUser, CloudRain, Cross, Crown, Footprints, LayoutGrid, List, Music, Sprout, Users, type LucideIcon } from 'lucide-react';

// Topics page categories stand out (Marius, Dec 14): each has its own colour and icon. Two views, switched like Reading
// Plans and remembered per account: "Categories" (big cards, tap to open) and "List" (every category with its topics).
const topicGroupLook: Record<string, { icon: LucideIcon; tone: string }> = {
  'God and Jesus': { icon: Crown, tone: 'from-amber-500 to-orange-600' },
  Salvation: { icon: Cross, tone: 'from-rose-500 to-red-600' },
  'Worship and church': { icon: Music, tone: 'from-sky-500 to-blue-600' },
  'Christian life': { icon: Footprints, tone: 'from-emerald-500 to-teal-600' },
  'Fruit and character': { icon: Sprout, tone: 'from-lime-500 to-green-600' },
  'Family and friends': { icon: Users, tone: 'from-pink-500 to-fuchsia-600' },
  'Hard times': { icon: CloudRain, tone: 'from-slate-500 to-slate-700' },
  'Bible people': { icon: BookUser, tone: 'from-violet-500 to-indigo-600' },
};
type TopicLayout = 'grid' | 'list';
const topicLayoutKey = (userId?: string) => `qnlbc-bible-topic-layout:${userId || 'device'}`;

const action = 'ui-secondary min-h-11';

/** What was open in a verse's Study when the reader tapped a link, so Back can show it the same way again. */
export type StudyView = { words?: boolean; crossRefs?: boolean; moreRefs?: boolean; expanded?: string[]; see?: Record<string, string>; scroll?: number };
const ViewContext = createContext<StudyView>({});
const sectionHeading = 'border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300';

function StudyReference({ value, open }: { value: string; open: (ref: VerseRef) => void }) {
  const ref = parseReference(value);
  return ref ? <button type="button" className={action} onClick={() => open(ref)}>{referenceLabel(ref)}</button> : null;
}

type Block = { kind: 'head' | 'section' | 'para' | 'footnote'; text: string; label?: string };

// Commentary text comes as plain lines. Turn it into blocks with a clear hierarchy (Marius, Dec 10: "masyadong halo halo"):
// short headings ("Introduction", "Preface to the Book of Genesis", "INTRODUCTION."), each note led by the bold phrase
// of the verse it explains (Barnes: "Phrase. Note"), and Barnes' "(a)" cross-reference lines small.
export function commentaryBlocks(text: string, kind: CommentaryId): Block[] {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map((line): Block => {
    if (/^[A-Z][A-Z ,.'’()-]{3,80}$/.test(line)) return { kind: 'section', text: line.replace(/\.$/, '') };
    if (line.length <= 60 && !/[.:;,]$/.test(line) && !/ - /.test(line)) return { kind: 'head', text: line };
    if (kind === 'barnes' && /^\([a-z]\) /.test(line)) return { kind: 'footnote', text: line };
    const lead = kind === 'barnes' ? /^([^.?!()]{2,60}[^.?!()\s])\. (.+)$/u.exec(line)
      : kind === 'robertson' ? /^([^.()]{1,80}\([^)]{0,80}\))\.?\s*(.+)$/u.exec(line) : null;
    return lead ? { kind: 'para', label: lead[1], text: lead[2] } : { kind: 'para', text: line };
  });
}

const linkClass = 'font-medium text-sky-700 underline decoration-sky-400/60 decoration-dotted underline-offset-4 dark:text-sky-300';
// Commentary abbreviations the reader's own book lookup doesn't know ("Mt 5:3", "Ps 23:1", "1Kgs 8:1").
const abbreviations: Record<string, string> = { mt: 'MAT', mr: 'MRK', lu: 'LUK', ac: 'ACT', ro: 'ROM', ge: 'GEN', ex: 'EXO', nu: 'NUM', de: 'DEU', ps: 'PSA', is: 'ISA', he: 'HEB', re: 'REV', phi: 'PHP', plm: 'PHM', jde: 'JUD', '1kgs': '1KI', '2kgs': '2KI', '1timm': '1TI' };
function commentaryReference(name: string, chapter: string, verse: string): VerseRef | null {
  const book = abbreviations[name.replace(/[\s.]/g, '').toLowerCase()];
  return book ? { book, chapter: Number(chapter), verse: Number(verse) } : parseReference(`${name.replace(/\.$/, '')} ${chapter}:${verse}`);
}
// "see the note on Pro 1:7", "See on Ge 1:1", "See Mt 5:3", "Book C:V", or a bare "C:V" (same book).
// Scofield's own pointers read: See Scofield "Matthew 6:33".
const refPattern = /(\b[Ss]ee (?:the )?(?:(?:notes?|remarks?) )?(?:on |at )?(?:Scofield ")?)?(?:\b((?:[1-3]\s?)?[A-Z][a-z]+\.?)\s)?\b(\d{1,3}):(\d{1,3})(?:\s?[-–]\s?\d{1,3}(?::\d{1,3})?)?/gu;

/** Plain text with tappable references. A "See ..." pointer opens that verse's note from the same commentary inline
 *  (as the old "See" links did); any other reference opens the verse in the reader. */
function RichText({ text, book, open, onSee, openSee, nested }: { text: string; book: string; open: (ref: VerseRef) => void; onSee?: (ref: VerseRef) => void; openSee?: string | null; nested?: boolean }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(refPattern)) {
    const [whole, see, name, chapter, verse] = match;
    const at = (match.index ?? 0) + (see?.length ?? 0);
    const target = name ? commentaryReference(name, chapter, verse) : { book, chapter: Number(chapter), verse: Number(verse) };
    if (!target) continue;
    const label = whole.slice(see?.length ?? 0).trim();
    out.push(text.slice(last, at));
    if (see && onSee && !nested) {
      const key = `${target.book}.${target.chapter}.${target.verse}`;
      out.push(<button key={at} type="button" aria-expanded={openSee === key} className={linkClass} onClick={() => onSee(target)}>{label}</button>);
    } else out.push(<button key={at} type="button" className={linkClass} onClick={() => open(target)}>{label}</button>);
    last = at + label.length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

function CommentaryBody({ text, kind, book, open, nested = false, viewKey = '' }: { text: string; kind: CommentaryId; book: string; open: (ref: VerseRef) => void; nested?: boolean; viewKey?: string }) {
  const view = useContext(ViewContext);
  const [seeRef, setSeeRefState] = useState<VerseRef | null>(() => (!nested && viewKey && parseReference(view.see?.[viewKey] ?? '')) || null);
  const setSeeRef = (update: (current: VerseRef | null) => VerseRef | null) => setSeeRefState(current => {
    const next = update(current);
    if (viewKey) view.see = { ...view.see, [viewKey]: next ? `${next.book}.${next.chapter}.${next.verse}` : '' };
    return next;
  });
  const [linked, setLinked] = useState<CommentaryNote | 'loading' | 'missing' | null>(null);
  const long = !nested && text.length > 900;
  const [expanded, setExpandedState] = useState(() => !!viewKey && !!view.expanded?.includes(viewKey));
  const setExpanded = (update: (value: boolean) => boolean) => setExpandedState(value => {
    const next = update(value);
    if (viewKey) view.expanded = [...(view.expanded ?? []).filter(key => key !== viewKey), ...(next ? [viewKey] : [])];
    return next;
  });
  useEffect(() => {
    if (!seeRef) { setLinked(null); return; }
    let active = true;
    setLinked('loading');
    loadCommentary(kind, seeRef.book, seeRef.chapter, seeRef.verse)
      .then(result => { if (active) setLinked(result.text ? result : 'missing'); })
      .catch(() => { if (active) setLinked('missing'); });
    return () => { active = false; };
  }, [seeRef, kind]);
  const blocks = useMemo(() => commentaryBlocks(text, kind), [text, kind]);
  const seeKey = seeRef && `${seeRef.book}.${seeRef.chapter}.${seeRef.verse}`;
  const rich = (value: string) => <RichText text={value} book={book} open={open} nested={nested} openSee={seeKey}
    onSee={ref => setSeeRef(current => current && `${current.book}.${current.chapter}.${current.verse}` === `${ref.book}.${ref.chapter}.${ref.verse}` ? null : ref)} />;
  return <div>
    <div className={`space-y-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-200 ${long && !expanded ? 'max-h-80 overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)]' : ''}`}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'section': return <h5 key={index} className="pt-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{block.text}</h5>;
          case 'head': return <h5 key={index} className={`${index ? 'pt-2' : ''} font-semibold text-slate-900 dark:text-white`}>{block.text}</h5>;
          case 'footnote': return <p key={index} className="text-sm text-slate-500 dark:text-slate-400">{rich(block.text)}</p>;
          default: return <p key={index}>{block.label && <strong className="font-semibold text-slate-900 dark:text-white">{block.label}. </strong>}{rich(block.text)}</p>;
        }
      })}
    </div>
    {long && <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-sky-700 dark:text-sky-300" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Read more'}</button>}
    {seeRef && <div aria-live="polite" className="mt-3 rounded-xl border-l-4 border-sky-500 bg-sky-500/10 p-3">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Note on {referenceLabel(seeRef)}</p>
      {linked === 'loading' || linked === null ? <p className="text-sm">Loading note…</p>
        : linked === 'missing' ? <p className="text-sm">No note found for {referenceLabel(seeRef)}.</p>
        : <CommentaryBody text={linked.text} kind={kind} book={seeRef.book} open={open} nested />}
    </div>}
  </div>;
}

const choiceKey = (userId: string) => `qnlbc-bible-commentary:${userId}`;
type LoadedCommentary = { id: CommentaryId; name: string; note: CommentaryNote };

/** The commentaries this account turned on in Reading settings > Commentary. With more than one, chips pick which note
 *  to read; the choice is remembered per account. */
function Commentaries({ reference, open, userId }: { reference: string; open: (ref: VerseRef) => void; userId: string }) {
  const view = useContext(ViewContext);
  const [book, chapter, verse] = reference.split('.');
  const [found, setFound] = useState<LoadedCommentary[] | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<string>(() => { try { return localStorage.getItem(choiceKey(userId)) ?? 'barnes'; } catch { return 'barnes'; } });
  useEffect(() => {
    let active = true;
    setFound(null);
    const enabled = enabledCommentaries(userId);
    const sources = commentariesFor(book).filter(item => enabled.includes(item.id));
    void Promise.allSettled(sources.map(item => loadCommentary(item.id, book, Number(chapter), Number(verse)))).then(results => {
      if (!active) return;
      const loaded = results.flatMap((result, index) => result.status === 'fulfilled' && (result.value.text || result.value.intro) ? [{ id: sources[index].id, name: sources[index].name, note: result.value }] : []);
      setFound(!loaded.length && results.some(result => result.status === 'rejected') ? 'error' : loaded);
    });
    return () => { active = false; };
  }, [book, chapter, verse, attempt, userId]);
  if (found === null) return <p role="status" className="text-sm">Loading commentary…</p>;
  if (found === 'error') return <p role="status" className="text-sm">Connect to load commentary for this chapter. <button className={action} type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>;
  if (!found.length) return null;
  const shown = found.find(item => item.id === choice) ?? found[0];
  const pick = (id: CommentaryId) => { setChoice(id); try { localStorage.setItem(choiceKey(userId), id); } catch { /* private mode */ } };
  const { intro, text, range, wholeChapter } = shown.note;
  return <section className="space-y-2">
    <h4 className={sectionHeading}>Commentary</h4>
    {found.length > 1 && <div role="group" aria-label="Commentary" className="flex flex-wrap gap-2">
      {found.map(item => <button key={item.id} type="button" aria-pressed={item.id === shown.id} onClick={() => pick(item.id)}
        className="min-h-9 rounded-full border border-slate-300 px-3 text-sm font-medium aria-pressed:border-sky-600 aria-pressed:bg-sky-600 aria-pressed:text-white dark:border-slate-600 dark:aria-pressed:border-sky-500 dark:aria-pressed:bg-sky-500 dark:aria-pressed:text-slate-950">{item.name}</button>)}
    </div>}
    {found.length === 1 && <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{shown.name}</p>}
    {intro && <details className="rounded-xl border border-slate-300/60 px-3 dark:border-slate-700" open={!!view.expanded?.includes(`intro:${shown.id}`)}
      onToggle={event => { const key = `intro:${shown.id}`; view.expanded = [...(view.expanded ?? []).filter(item => item !== key), ...(event.currentTarget.open ? [key] : [])]; }}>
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Chapter {chapter} introduction</summary><div className="pb-3"><CommentaryBody key={`i${shown.id}${reference}`} viewKey={`i:${shown.id}`} text={intro} kind={shown.id} book={book} open={open} /></div></details>}
    {wholeChapter && <p className="text-xs text-slate-500 dark:text-slate-400">{shown.name} writes on the whole chapter.</p>}
    {range !== null && <p className="text-xs text-slate-500 dark:text-slate-400">This note covers a passage starting at verse {range}.</p>}
    {text && <CommentaryBody key={`${shown.id}${reference}`} viewKey={`n:${shown.id}`} text={text} kind={shown.id} book={book} open={open} />}
  </section>;
}

export function VerseStudy({ reference, open: openVerse, userId, initialView }: { reference: string; open: (ref: VerseRef, view: StudyView) => void; userId: string; initialView?: StudyView }) {
  const view = useRef<StudyView>({ ...initialView }).current;
  const root = useRef<HTMLDivElement>(null);
  const scroller = () => { let node = root.current?.parentElement; while (node && !(node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY))) node = node.parentElement; return node; };
  // Every link in Study goes through here, so Back can come back to this verse exactly as it was.
  const open = (ref: VerseRef) => openVerse(ref, { ...view, scroll: scroller()?.scrollTop ?? 0 });
  useEffect(() => {
    if (!initialView?.scroll) return;
    // Commentary and study files load asynchronously; keep restoring the scroll until the content is tall enough.
    const timers = [0, 150, 400, 800, 1500].map(delay => setTimeout(() => { const node = scroller(); if (node) node.scrollTop = initialView.scroll!; }, delay));
    return () => timers.forEach(clearTimeout);
  }, []);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadVerseStudy>>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<{ index: number; numbers: string[] } | null>(null);
  const [definitions, setDefinitions] = useState<Awaited<ReturnType<typeof loadStrongEntries>>>();
  const [wordError, setWordError] = useState(false);

  useEffect(() => {
    let active = true;
    setError(false);
    void loadVerseStudy(reference).then(result => {
      if (active) setData(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt, reference]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setDefinitions(undefined);
    setWordError(false);
    void loadStrongEntries(selected.numbers).then(result => {
      if (active) setDefinitions(result);
    }).catch(() => { if (active) setWordError(true); });
    return () => { active = false; };
  }, [selected]);

  return <ViewContext.Provider value={view}><div ref={root} className="space-y-3">
    {error && <p role="status" className="text-sm">Connect to load study sources for this book. <button className={action} type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {!data && !error && <p role="status" className="text-sm">Loading study sources…</p>}
    {/* Order (Marius, Dec 10): Commentary on top and open, then Hebrew/Greek meaning and Cross-references, both collapsed. */}
    <Commentaries reference={reference} open={open} userId={userId} />
    {data && <>
      {data.words.some(Array.isArray) && <details className="space-y-2" open={view.words} onToggle={event => { view.words = event.currentTarget.open; }}>
        <summary className="min-h-11 cursor-pointer border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Hebrew/Greek meaning</summary>
        <p className="text-xs text-slate-500 dark:text-slate-400">Tap a word to see its Hebrew/Greek meaning.</p>
        <p className="leading-relaxed">{data.words.map((word, index) => typeof word === 'string' ? word.replace(/\s+/g, ' ') :
          <button key={index} type="button" className="min-h-9 underline decoration-dotted underline-offset-4" aria-pressed={selected?.index === index} onClick={() => setSelected({ index, numbers: word.slice(1) })}>{word[0]}</button>)}</p>
        {selected && <div aria-live="polite">
          {wordError ? <p>Connect to load this dictionary. <button type="button" className={action} onClick={() => setSelected({ ...selected })}>Retry</button></p>
            : !definitions ? <p>Loading definition…</p>
            : !definitions.length ? <p>No dictionary entry is available for this word.</p>
            : definitions.map(({ number, details: [headword, definition] }) => <div key={number} className="mb-2 rounded-xl border border-slate-300/60 p-3 text-sm"><strong>{number} · {headword}</strong><p className="mt-1">{definition.replace(/\n/g, ' ')}</p></div>)}
        </div>}
      </details>}
      {!!data.refs.length && <details className="space-y-2" open={view.crossRefs} onToggle={event => { view.crossRefs = event.currentTarget.open; }}>
        <summary className="min-h-11 cursor-pointer border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Cross-references <span className="font-normal text-slate-500 dark:text-slate-400">({data.refs.length})</span></summary>
        <div className="flex flex-wrap gap-2">{data.refs.slice(0, 12).map(target => <StudyReference key={target} value={target} open={open} />)}</div>
        {data.refs.length > 12 && <details open={view.moreRefs} onToggle={event => { view.moreRefs = event.currentTarget.open; }}><summary className="cursor-pointer py-2 text-sm">More cross-references</summary><div className="flex flex-wrap gap-2">{data.refs.slice(12).map(target => <StudyReference key={target} value={target} open={open} />)}</div></details>}
      </details>}
    </>}
  </div></ViewContext.Provider>;
}

const PAGE = 20;
const rowClass = 'flex min-h-12 w-full items-center justify-between gap-3 border-b border-slate-200 px-1 py-3 text-left dark:border-slate-700';
const groupHeading = 'mb-1 mt-4 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';
const plural = (count: number, word: string) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;

function TopicVerse({ value, bible, language, open }: { value: string; bible?: BibleText; language: string; open: (ref: VerseRef) => void }) {
  const link = topicReference(value, language);
  if (!link) return null;
  const text = topicPassageText(bible, value);
  return <button type="button" className="block w-full rounded-xl border border-slate-200 p-3 text-left dark:border-slate-700" onClick={() => open(link.ref)}>
    <span className="block text-sm font-bold text-sky-700 dark:text-sky-300">{link.label}</span>
    {text && <span className="mt-1 line-clamp-3 text-sm leading-relaxed">{text}</span>}
  </button>;
}

/**
 * Topics (Nave's). Marius (Dec 11) found one topic too long with no hierarchy, and picked "contents, then drill in":
 * a topic opens as a short contents page (sections with counts, related topics), and a section opens its own page
 * of verses with their text, 20 at a time. The top bar Back (and phone Back) steps out one level; no in-page back link (one back per screen). With query/onQueryChange the search box lives
 * in the app's top bar and results follow typing.
 */
export function BibleTopics({ open, language = 'en', bible, visible = true, query: controlledQuery, onQueryChange, userId }: { open: (ref: VerseRef) => void; language?: string; bible?: BibleText; visible?: boolean; query?: string; onQueryChange?: (value: string) => void; userId?: string }) {
  const [ownQuery, setOwnQuery] = useState('');
  const [ownSubmitted, setSubmitted] = useState('');
  const controlled = onQueryChange !== undefined;
  const query = controlled ? controlledQuery ?? '' : ownQuery;
  const setQuery = controlled ? onQueryChange : setOwnQuery;
  const deferred = React.useDeferredValue(query).trim();
  const submitted = controlled ? (deferred.length >= 2 ? deferred : '') : ownSubmitted;
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The open topic, then the open section of it; each remembers the scroll of the page under it for Back.
  const [trail, setTrail] = useState<{ title: string; scroll: number }[]>([]);
  const [section, setSection] = useState<{ index: number; scroll: number } | null>(null);
  const [shown, setShown] = useState(PAGE);
  // All topics A–Z (Marius, Dec 14): one letter at a time, so the 5,000+ titles never render at once.
  const [browse, setBrowse] = useState<{ letter: string; scroll: number } | null>(null);
  const [layout, setLayoutState] = useState<TopicLayout>(() => { try { return localStorage.getItem(topicLayoutKey(userId)) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } });
  const setLayout = (next: TopicLayout) => { setLayoutState(next); try { localStorage.setItem(topicLayoutKey(userId), next); } catch { /* still switches for this visit */ } };
  // The category opened from the Categories view.
  const [openGroup, setOpenGroup] = useState<{ name: string; scroll: number } | null>(null);
  useEffect(() => {
    let active = true;
    setError(false);
    void loadTopics().then(value => { if (active) setTopics(value); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  const results = useMemo(() => topics && submitted ? searchTopics(topics, submitted) : [], [topics, submitted]);
  const current = trail.at(-1);
  const topic = useMemo(() => current && topics?.find(([title]) => title === current.title), [current, topics]);
  const outline = useMemo(() => topic ? topicOutline(topic) : null, [topic]);
  const group = section && outline?.groups[section.index];
  const titles = useMemo(() => new Set(topics?.map(([title]) => title)), [topics]);
  // A new search starts from the results again.
  useEffect(() => { setTrail([]); setSection(null); setBrowse(null); setOpenGroup(null); }, [submitted]);
  const toTop = () => requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  const restore = (scroll: number) => requestAnimationFrame(() => window.scrollTo({ top: scroll }));
  const openTopic = (title: string) => { setTrail(value => [...value, { title, scroll: window.scrollY }]); setSection(null); toTop(); };
  const openSection = (index: number) => { setSection({ index, scroll: window.scrollY }); setShown(PAGE); toTop(); };
  const closeSection = () => { if (section) restore(section.scroll); setSection(null); };
  const closeTopic = () => { if (current) restore(current.scroll); setTrail(value => value.slice(0, -1)); };
  useBackLayer(visible && !!section, closeSection);
  useBackLayer(visible && !section && trail.length > 0, closeTopic);
  const closeBrowse = () => { if (browse) restore(browse.scroll); setBrowse(null); };
  useBackLayer(visible && !!browse && trail.length === 0, closeBrowse);
  const closeGroup = () => { if (openGroup) restore(openGroup.scroll); setOpenGroup(null); };
  useBackLayer(visible && !!openGroup && !browse && trail.length === 0, closeGroup);
  const letters = useMemo(() => topics ? topicsByLetter(topics.map(([title]) => title)) : [], [topics]);
  const find = (value: string) => { setQuery(value); setSubmitted(value.trim()); };

  if (topics && current && outline && group && section) {
    const verses: { heading?: string; value: string }[] = [
      ...group.references.map(value => ({ value })),
      ...group.items.flatMap(item => item.references.map((value, index) => ({ heading: index === 0 ? item.label : undefined, value }))),
    ];
    return <div className="space-y-3">
      <div><h2 className="text-lg font-bold">{group.label}</h2><p className="text-sm text-slate-500 dark:text-slate-400">{current.title} · {plural(group.count, 'verse')}</p></div>
      <div className="space-y-2">
        {verses.slice(0, shown).map(({ heading, value }, index) => <React.Fragment key={index}>
          {heading && <h3 className="pt-2 text-sm font-semibold">{heading}</h3>}
          <TopicVerse value={value} bible={bible} language={language} open={open} />
        </React.Fragment>)}
      </div>
      {verses.length > shown && <button type="button" className={`${action} w-full`} onClick={() => setShown(value => value + PAGE)}>Show {Math.min(PAGE, verses.length - shown)} more of {verses.length - shown}</button>}
    </div>;
  }

  if (topics && current && outline) {
    const teaching = outline.groups.map((item, index) => [item, index] as const).filter(([item]) => item.kind === 'teaching');
    const examples = outline.groups.map((item, index) => [item, index] as const).filter(([item]) => item.kind === 'examples');
    const row = ([item, index]: readonly [TopicGroup, number]) => <button key={index} type="button" className={rowClass} onClick={() => openSection(index)}>
      <span className="min-w-0">{item.label}</span>
      <span className="shrink-0 text-sm text-slate-500 dark:text-slate-400">{item.count} ›</span>
    </button>;
    const related = outline.related.filter(name => titles.has(name));
    return <div className="space-y-3">
      <div className="rounded-2xl bg-gradient-to-br from-sky-600 to-indigo-600 p-4 text-white">
        <h2 className="text-xl font-bold">{current.title}</h2>
        <p className="text-sm opacity-90">{plural(outline.count, 'verse')} in {plural(outline.groups.length, 'section')}</p>
      </div>
      {!!teaching.length && <div><h3 className={groupHeading}>Teaching</h3>{teaching.map(row)}</div>}
      {!!examples.length && <div><h3 className={groupHeading}>People and examples</h3>{examples.map(row)}</div>}
      {!!related.length && <div><h3 className={groupHeading}>Related topics</h3>
        <div className="flex flex-wrap gap-2">{related.map(name => <button key={name} type="button" className={action} onClick={() => openTopic(name)}>{name}</button>)}</div>
      </div>}
    </div>;
  }

  if (topics && openGroup && !browse && !submitted) {
    const look = topicGroupLook[openGroup.name];
    const Icon = look?.icon ?? List;
    const list = (topicGroups.find(([name]) => name === openGroup.name)?.[1] ?? []).filter(title => titles.has(title));
    return <div className="space-y-3">
      <div className={`flex items-center gap-3 rounded-2xl bg-gradient-to-br ${look?.tone ?? 'from-sky-600 to-indigo-600'} p-4 text-white`}>
        <Icon aria-hidden="true" className="size-8 shrink-0" />
        <div><h2 className="text-xl font-bold">{openGroup.name}</h2><p className="text-sm opacity-90">{plural(list.length, 'topic')}</p></div>
      </div>
      <div>{list.map(title => <button key={title} type="button" className={rowClass} onClick={() => openTopic(title)}>
        <span className="min-w-0 font-medium">{topicChipLabel(title)}</span><span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
      </button>)}</div>
    </div>;
  }

  if (topics && browse && !submitted) {
    const list = letters.find(([letter]) => letter === browse.letter)?.[1] ?? [];
    return <div className="space-y-3">
      <div><h2 className="text-lg font-bold">All topics A–Z</h2><p className="text-sm text-slate-500 dark:text-slate-400">{topics.length.toLocaleString('en')} topics from Nave’s Topical Bible</p></div>
      <nav aria-label="Jump to letter" className="flex flex-wrap gap-1 py-1">
        {letters.map(([letter]) => <button key={letter} type="button" aria-pressed={letter === browse.letter} onClick={() => setBrowse(value => value && { ...value, letter })}
          className={`grid size-9 place-items-center rounded-lg text-sm font-semibold ${letter === browse.letter ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{letter}</button>)}
      </nav>
      <div>{list.map(title => <button key={title} type="button" className={rowClass} onClick={() => openTopic(title)}>
        <span className="min-w-0">{title}</span><span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
      </button>)}</div>
    </div>;
  }

  return <div className="space-y-3">
    {!controlled && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); find(query); }}>
      <input className="ui-input min-h-11 min-w-0 flex-1" aria-label="Search topical index" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search topics, e.g. faith, prayer, Abraham" />
      <button className={action}>Find</button>
    </form>}
    {error ? <p role="status">Connect once to download the topical index. <button type="button" className={action} onClick={() => setAttempt(value => value + 1)}>Retry</button></p>
      : topics === null ? <p role="status">Loading topics…</p>
      : !submitted ? <div className="space-y-2">
        <p className="text-sm">{controlled ? `Tap the search icon above to search ${topics.length.toLocaleString('en')} topics, or pick one:` : `Search ${topics.length.toLocaleString('en')} topics from Nave’s Topical Bible.`}</p>
        <div className="flex justify-end"><div role="group" aria-label="Topics view" className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
          {([['grid', LayoutGrid, 'Categories'], ['list', List, 'List']] as const).map(([value, Icon, label]) =>
            <button key={value} type="button" aria-label={label} title={label} aria-pressed={layout === value} onClick={() => setLayout(value)}
              className={`grid size-9 place-items-center rounded-lg ${layout === value ? 'bg-[#1d63ed] text-white' : 'text-slate-600 dark:text-slate-400'}`}><Icon aria-hidden="true" className="size-4" /></button>)}
        </div></div>
        {layout === 'grid' ? <div className="grid grid-cols-2 gap-3">
          {topicGroups.map(([name, list]) => {
            const look = topicGroupLook[name];
            const Icon = look?.icon ?? List;
            const count = list.filter(title => titles.has(title)).length;
            return !!count && <button key={name} type="button" onClick={() => { setOpenGroup({ name, scroll: window.scrollY }); toTop(); }}
              className={`flex min-h-28 flex-col justify-between rounded-2xl bg-gradient-to-br ${look?.tone ?? 'from-sky-600 to-indigo-600'} p-3.5 text-left text-white shadow-sm active:scale-[0.98] transition-transform`}>
              <Icon aria-hidden="true" className="size-7" />
              <span><span className="block text-base font-bold leading-tight">{name}</span><span className="block text-xs opacity-90">{plural(count, 'topic')}</span></span>
            </button>;
          })}
        </div> : topicGroups.map(([name, list]) => {
          const look = topicGroupLook[name];
          const Icon = look?.icon ?? List;
          const found = list.filter(title => titles.has(title));
          return !!found.length && <section key={name} aria-label={name} className="pt-2">
            <h3 className={`mb-2 flex items-center gap-2 rounded-xl bg-gradient-to-r ${look?.tone ?? 'from-sky-600 to-indigo-600'} px-3 py-2 text-base font-bold text-white`}><Icon aria-hidden="true" className="size-5" />{name}</h3>
            <div className="flex flex-wrap gap-2">{found.map(title => <button key={title} type="button" className={action} onClick={() => openTopic(title)}>{topicChipLabel(title)}</button>)}</div>
          </section>;
        })}
        <button type="button" className={`${rowClass} mt-4 font-semibold`} onClick={() => { setBrowse({ letter: letters[0]?.[0] ?? 'A', scroll: window.scrollY }); toTop(); }}>
          <span>All topics A–Z</span><span className="shrink-0 text-sm font-normal text-slate-500 dark:text-slate-400">{topics.length.toLocaleString('en')} ›</span>
        </button>
      </div>
      : results.length === 0 ? <p>No topics match “{submitted}”.</p>
      : <div>{results.map(item => <button key={item[0]} type="button" className={rowClass} onClick={() => openTopic(item[0])}>
        <span className="min-w-0 font-semibold">{item[0]}</span>
        <span className="shrink-0 text-sm text-slate-500 dark:text-slate-400">{plural(topicOutline(item).count, 'verse')} ›</span>
      </button>)}</div>}
  </div>;
}
