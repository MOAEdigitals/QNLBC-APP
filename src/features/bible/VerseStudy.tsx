import React, { useEffect, useMemo, useState } from 'react';
import { parseReference, referenceLabel, type VerseRef } from './model';
import { loadBaptistCommentary, loadStrongEntries, loadTopics, loadVerseStudy } from './studyAssets';
import { searchTopics, topicReference, type Topic } from './topics';

const action = 'ui-secondary min-h-11';

function StudyReference({ value, open }: { value: string; open: (ref: VerseRef) => void }) {
  const ref = parseReference(value);
  return ref ? <button type="button" className={action} onClick={() => open(ref)}>{referenceLabel(ref)}</button> : null;
}

type Block = { kind: 'title' | 'label' | 'head' | 'para' | 'list' | 'section'; text: string; label?: string; items?: string[] };

// Commentary text comes as plain lines. Turn it into blocks with a clear hierarchy (Marius, Dec 10: "masyadong halo halo"):
// book intro title, WRITER/DATE/THEME labels, word-note headwords, real lists and paragraphs.
export function commentaryBlocks(text: string, kind: 'scofield' | 'robertson' | 'spurgeon'): Block[] {
  const lines: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (lines.length && /,$/.test(lines[lines.length - 1])) lines[lines.length - 1] += ` ${line}`;
    else lines.push(line);
  }
  const blocks: Block[] = [];
  lines.forEach((line, index) => {
    const next = lines[index + 1];
    const previous = blocks[blocks.length - 1];
    if (kind === 'spurgeon') {
      blocks.push(/^[A-Z][A-Z .]{3,40}$/.test(line) ? { kind: 'section', text: line.replace(/\.$/, '') } : { kind: 'para', text: line });
      return;
    }
    if (kind === 'robertson') {
      const lead = /^([^.()]{1,80}\([^)]{0,80}\))\.?\s*(.*)$/u.exec(line);
      blocks.push(lead ? { kind: 'para', label: lead[1], text: lead[2] } : { kind: 'para', text: line });
      return;
    }
    const intro = /^Book Introduction\s*-\s*(.+)$/i.exec(line);
    if (intro) { blocks.push({ kind: 'title', text: `Introduction to ${intro[1]}` }); return; }
    if (/^Read first chapter of /i.test(line)) return;
    const label = /^([A-Z][A-Z ]{2,20}):\s*(.*)$/.exec(line);
    if (label) { blocks.push({ kind: 'label', label: label[1].charAt(0) + label[1].slice(1).toLowerCase(), text: label[2] }); return; }
    if (previous?.kind === 'para' && /:$/.test(previous.text) && /\d\.\s+[A-Z]/.test(line)) {
      blocks.push({ kind: 'list', text: '', items: line.split(/(?<=\d)\.\s+(?=[A-Z])/).map(item => item.replace(/\.$/, '')) });
      return;
    }
    const first = index === 0 || previous?.kind === 'title';
    if (next && ((first && line.length <= 60 && previous?.kind !== 'title') || (line.length <= 30 && !/[.:]$/.test(line)))) {
      blocks.push({ kind: 'head', text: line });
      return;
    }
    blocks.push({ kind: 'para', text: line });
  });
  return blocks;
}

const linkClass = 'font-medium text-sky-700 underline decoration-sky-400/60 decoration-dotted underline-offset-4 dark:text-sky-300';
const refPattern = /Scofield "([^"]+)"|(?:\b((?:[1-3]\s?)?[A-Z][a-z]+\.?)\s)?\b(\d{1,3}):(\d{1,3})(?:\s?[-–]\s?\d{1,3}(?::\d{1,3})?)?/gu;

// Plain text with tappable references: "John 21:24", bare "1:1-14" (same book) and Scofield's own "See" links.
function RichText({ text, book, open, onScofield, openScofield, nested }: { text: string; book: string; open: (ref: VerseRef) => void; onScofield?: (ref: string) => void; openScofield?: string | null; nested?: boolean }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(refPattern)) {
    const [whole, scofield, name, chapter, verse] = match;
    const at = match.index ?? 0;
    let target: VerseRef | null = null;
    if (scofield) {
      if (onScofield && !nested && parseReference(scofield)) {
        out.push(text.slice(last, at), <button key={at} type="button" aria-expanded={openScofield === scofield} className={linkClass} onClick={() => onScofield(scofield)}>Scofield note on {scofield}</button>);
        last = at + whole.length;
      }
      continue;
    }
    if (name) {
      target = parseReference(`${name.replace(/\.$/, '')} ${chapter}:${verse}`);
      if (!target) continue;
    } else target = { book, chapter: Number(chapter), verse: Number(verse) };
    out.push(text.slice(last, at), <button key={at} type="button" className={linkClass} onClick={() => open(target!)}>{whole.trim()}</button>);
    last = at + whole.length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

function CommentaryBody({ text, kind, book, open, nested = false }: { text: string; kind: 'scofield' | 'robertson' | 'spurgeon'; book: string; open: (ref: VerseRef) => void; nested?: boolean }) {
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [linked, setLinked] = useState<{ ref: string; note: string } | 'loading' | 'missing' | null>(null);
  const long = !nested && text.length > 900;
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); setOpenRef(null); }, [text]);
  useEffect(() => {
    if (!openRef) { setLinked(null); return; }
    const ref = parseReference(openRef);
    if (!ref) { setLinked('missing'); return; }
    let active = true;
    setLinked('loading');
    loadVerseStudy(`${ref.book}.${ref.chapter}.${ref.verse}`)
      .then(result => { if (active) setLinked(result.commentary ? { ref: openRef, note: result.commentary } : 'missing'); })
      .catch(() => { if (active) setLinked('missing'); });
    return () => { active = false; };
  }, [openRef]);
  const blocks = useMemo(() => commentaryBlocks(text, kind), [text, kind]);
  const rich = (value: string) => <RichText text={value} book={book} open={open} nested={nested} openScofield={openRef} onScofield={ref => setOpenRef(current => current === ref ? null : ref)} />;
  return <div>
    <div className={`space-y-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-200 ${long && !expanded ? 'max-h-80 overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)]' : ''}`}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'title': return <h5 key={index} className="text-base font-semibold text-slate-900 dark:text-white">{block.text}</h5>;
          case 'section': return <h5 key={index} className="pt-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{block.text}</h5>;
          case 'head': return <h5 key={index} className={`${index ? 'pt-2' : ''} font-semibold text-slate-900 dark:text-white`}>{block.text}</h5>;
          case 'label': return <div key={index}><p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{block.label}</p><p>{rich(block.text)}</p></div>;
          case 'list': return <ol key={index} className="list-decimal space-y-1.5 pl-5 marker:text-slate-400">{block.items!.map((item, i) => <li key={i} className="pl-1">{rich(item)}</li>)}</ol>;
          default: return <p key={index}>{block.label && <strong className="font-semibold text-slate-900 dark:text-white">{block.label}. </strong>}{rich(block.text)}</p>;
        }
      })}
    </div>
    {long && <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-sky-700 dark:text-sky-300" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Read more'}</button>}
    {openRef && <div aria-live="polite" className="mt-3 rounded-xl border-l-4 border-sky-500 bg-sky-500/10 p-3">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">{openRef}</p>
      {linked === 'loading' || linked === null ? <p className="text-sm">Loading note…</p>
        : linked === 'missing' ? <p className="text-sm">No Scofield note found for {openRef}.</p>
        : <CommentaryBody text={linked.note} kind="scofield" book={parseReference(openRef)?.book ?? book} open={open} nested />}
    </div>}
  </div>;
}

export function VerseStudy({ reference, open }: { reference: string; open: (ref: VerseRef) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadVerseStudy>>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<{ index: number; numbers: string[] } | null>(null);
  const [definitions, setDefinitions] = useState<Awaited<ReturnType<typeof loadStrongEntries>>>();
  const [wordError, setWordError] = useState(false);
  const [baptist, setBaptist] = useState<{ spurgeon: string; robertson: string }>({ spurgeon: '', robertson: '' });

  useEffect(() => {
    let active = true;
    setBaptist({ spurgeon: '', robertson: '' });
    const [book, chapter, verse] = reference.split('.');
    void loadBaptistCommentary(book, Number(chapter), Number(verse)).then(result => { if (active) setBaptist(result); }).catch(() => undefined);
    return () => { active = false; };
  }, [reference]);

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

  return <div className="space-y-3">
    {error && <p role="status" className="text-sm">Connect to load study sources for this book. <button className={action} type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {!data && !error && <p role="status" className="text-sm">Loading study sources…</p>}
    {data && <>
      {/* Order (Marius, Dec 10): Scofield notes on top and open, then Original word, then Cross-references collapsed. */}
      {data.commentary && <section className="space-y-2"><h4 className="border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Scofield notes</h4><CommentaryBody key={reference} text={data.commentary} kind="scofield" book={reference.split('.')[0]} open={open} /></section>}
      {baptist.robertson && <section className="space-y-2"><h4 className="border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Robertson’s Word Pictures</h4><CommentaryBody key={`r${reference}`} text={baptist.robertson} kind="robertson" book={reference.split('.')[0]} open={open} /></section>}
      {baptist.spurgeon && <details className="space-y-2"><summary className="min-h-11 cursor-pointer border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Spurgeon on Psalm {reference.split('.')[1]} <span className="font-normal normal-case tracking-normal text-slate-500 dark:text-slate-400">(Treasury of David)</span></summary>
        <CommentaryBody key={`s${reference}`} text={baptist.spurgeon} kind="spurgeon" book="PSA" open={open} />
      </details>}
      {data.words.some(Array.isArray) && <section className="space-y-2">
        <h4 className="border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Original word</h4>
        <p className="text-xs text-slate-500 dark:text-slate-400">Tap a word to see its Hebrew/Greek meaning.</p>
        <p className="leading-relaxed">{data.words.map((word, index) => typeof word === 'string' ? word.replace(/\s+/g, ' ') :
          <button key={index} type="button" className="min-h-9 underline decoration-dotted underline-offset-4" aria-pressed={selected?.index === index} onClick={() => setSelected({ index, numbers: word.slice(1) })}>{word[0]}</button>)}</p>
        {selected && <div aria-live="polite">
          {wordError ? <p>Connect to load this dictionary. <button type="button" className={action} onClick={() => setSelected({ ...selected })}>Retry</button></p>
            : !definitions ? <p>Loading definition…</p>
            : !definitions.length ? <p>No dictionary entry is available for this word.</p>
            : definitions.map(({ number, details: [headword, definition] }) => <div key={number} className="mb-2 rounded-xl border border-slate-300/60 p-3 text-sm"><strong>{number} · {headword}</strong><p className="mt-1">{definition.replace(/\n/g, ' ')}</p></div>)}
        </div>}
      </section>}
      {!!data.refs.length && <details className="space-y-2">
        <summary className="min-h-11 cursor-pointer border-t border-slate-300/60 pt-3 text-xs font-bold uppercase tracking-wider text-sky-700 dark:border-slate-700 dark:text-sky-300">Cross-references <span className="font-normal text-slate-500 dark:text-slate-400">({data.refs.length})</span></summary>
        <div className="flex flex-wrap gap-2">{data.refs.slice(0, 12).map(target => <StudyReference key={target} value={target} open={open} />)}</div>
        {data.refs.length > 12 && <details><summary className="cursor-pointer py-2 text-sm">More cross-references</summary><div className="flex flex-wrap gap-2">{data.refs.slice(12).map(target => <StudyReference key={target} value={target} open={open} />)}</div></details>}
      </details>}
    </>}
  </div>;
}
const suggestedTopics = ['Faith', 'Prayer', 'Love', 'Grace Of God', 'Hope', 'Forgiveness', 'Salvation', 'Holy Spirit'];

function TopicReferences({ values, language, open }: { values: string[]; language: string; open: (ref: VerseRef) => void }) {
  const links = values.map(value => topicReference(value, language)).filter(item => item !== null);
  const button = ({ ref, label }: { ref: VerseRef; label: string }, index: number) =>
    <button key={index} type="button" className={action} onClick={() => open(ref)}>{label}</button>;
  return <>
    <div className="flex flex-wrap gap-2">{links.slice(0, 12).map(button)}</div>
    {links.length > 12 && <details><summary className="cursor-pointer py-2 text-sm">{links.length - 12} more references</summary><div className="flex flex-wrap gap-2">{links.slice(12).map((item, index) => button(item, index + 12))}</div></details>}
  </>;
}

/** Topics search. With query/onQueryChange the search box lives in the app's top bar and results follow typing. */
export function BibleTopics({ open, language = 'en', query: controlledQuery, onQueryChange }: { open: (ref: VerseRef) => void; language?: string; query?: string; onQueryChange?: (value: string) => void }) {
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
  useEffect(() => {
    let active = true;
    setError(false);
    void loadTopics().then(value => { if (active) setTopics(value); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  const results = useMemo(() => topics && submitted ? searchTopics(topics, submitted) : [], [topics, submitted]);
  const find = (value: string) => { setQuery(value); setSubmitted(value.trim()); };
  return <div className="space-y-3">
    {!controlled && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); find(query); }}>
      <input className="ui-input min-h-11 min-w-0 flex-1" aria-label="Search topical index" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search topics, e.g. faith, prayer, Abraham" />
      <button className={action}>Find</button>
    </form>}
    {error ? <p role="status">Connect once to download the topical index. <button type="button" className={action} onClick={() => setAttempt(value => value + 1)}>Retry</button></p>
      : topics === null ? <p role="status">Loading topics…</p>
      : !submitted ? <div className="space-y-2">
        <p className="text-sm">{controlled ? `Tap the search icon above to search ${topics.length.toLocaleString('en')} topics, or pick one:` : `Search ${topics.length.toLocaleString('en')} topics from Nave’s Topical Bible.`}</p>
        <div className="flex flex-wrap gap-2">{suggestedTopics.map(name => <button key={name} type="button" className={action} onClick={() => find(name)}>{name}</button>)}</div>
      </div>
      : results.length === 0 ? <p>No topics match “{submitted}”.</p>
      : <ul className="space-y-2">
        {results.map(([title, sections], index) => <li key={title}>
          <details open={index === 0 && results.length === 1} className="rounded-xl border border-slate-300/60 px-3">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">{title}</summary>
            <div className="space-y-3 pb-3">
              {sections.map(([level, label, references, seeAlso], sectionIndex) => <div key={sectionIndex} className={level ? 'space-y-1 pl-4' : 'space-y-1'}>
                {label && <p className={level ? 'text-sm' : 'text-sm font-semibold'}>{label}</p>}
                {!!references.length && <TopicReferences values={references} language={language} open={open} />}
                {!!seeAlso.length && <p className="text-sm">See also {seeAlso.map(name => <button key={name} type="button" className="min-h-9 px-1 underline" onClick={() => find(name)}>{name}</button>)}</p>}
              </div>)}
            </div>
          </details>
        </li>)}
      </ul>}
  </div>;
}
