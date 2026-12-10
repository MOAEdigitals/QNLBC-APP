import React, { useEffect, useMemo, useState } from 'react';
import { parseReference, referenceLabel, type VerseRef } from './model';
import { loadBaptistCommentary, loadStrongEntries, loadTopics, loadVerseStudy } from './studyAssets';
import { searchTopics, topicReference, type Topic } from './topics';

const action = 'ui-secondary min-h-11';

function StudyReference({ value, open }: { value: string; open: (ref: VerseRef) => void }) {
  const ref = parseReference(value);
  return ref ? <button type="button" className={action} onClick={() => open(ref)}>{referenceLabel(ref)}</button> : null;
}

// Scofield notes often point to a main note elsewhere: (See Scofield "Psalms 19:9"). Tapping one shows that note right here,
// one level deep, so the reader does not lose their place (Marius, Dec 10).
function ScofieldText({ text, depth = 0 }: { text: string; depth?: number }) {
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [linked, setLinked] = useState<{ ref: string; note: string } | 'loading' | 'missing' | null>(null);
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
  const parts = text.split(/Scofield "([^"]+)"/g);
  return <>
    <p className="whitespace-pre-wrap text-sm">{parts.map((part, index) => index % 2 === 0 ? part
      : depth > 0 || !parseReference(part) ? `Scofield "${part}"`
      : <button key={index} type="button" aria-expanded={openRef === part} className="font-semibold text-sky-600 underline decoration-dotted underline-offset-4 dark:text-sky-400" onClick={() => setOpenRef(current => current === part ? null : part)}>Scofield note on {part}</button>)}</p>
    {openRef && <div aria-live="polite" className="mt-2 rounded-xl border-l-4 border-sky-500 bg-sky-500/10 p-3">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">{openRef}</p>
      {linked === 'loading' || linked === null ? <p className="text-sm">Loading note…</p>
        : linked === 'missing' ? <p className="text-sm">No Scofield note found for {openRef}.</p>
        : <ScofieldText text={linked.note} depth={depth + 1} />}
    </div>}
  </>;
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
      {data.commentary && <section className="space-y-1"><h4 className="font-semibold">Scofield notes</h4><ScofieldText key={reference} text={data.commentary} /></section>}
      {baptist.robertson && <section className="space-y-1"><h4 className="font-semibold">Robertson’s Word Pictures</h4><p className="whitespace-pre-wrap text-sm">{baptist.robertson}</p></section>}
      {baptist.spurgeon && <details><summary className="cursor-pointer py-2 font-semibold">Spurgeon on Psalm {reference.split('.')[1]} <span className="text-sm font-normal text-slate-500 dark:text-slate-400">(Treasury of David)</span></summary>
        <div className="space-y-2 text-sm">{baptist.spurgeon.split('\n').map((line, index) => /^[A-Z][A-Z .]{3,40}$/.test(line) ? <h5 key={index} className="pt-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{line.replace(/\.$/, '')}</h5> : <p key={index}>{line}</p>)}</div>
      </details>}
      {data.words.some(Array.isArray) && <section className="space-y-2">
        <h4 className="font-semibold">Original word</h4>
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
        <summary className="cursor-pointer py-2 font-semibold">Cross-references <span className="text-sm font-normal text-slate-500 dark:text-slate-400">({data.refs.length})</span></summary>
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
