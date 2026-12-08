import React, { useEffect, useState } from 'react';
import { supabase } from '../../supabase';
import { parseReference, referenceLabel, type VerseRef } from './model';
import { loadStrongEntries, loadVerseStudy } from './studyAssets';

const action = 'ui-secondary min-h-11';

function StudyReference({ value, open }: { value: string; open: (ref: VerseRef) => void }) {
  const ref = parseReference(value);
  return ref ? <button type="button" className={action} onClick={() => open(ref)}>{referenceLabel(ref)}</button> : null;
}

export function VerseStudy({ reference, open }: { reference: string; open: (ref: VerseRef) => void }) {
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

  return <div className="space-y-3">
    {error && <p role="status" className="text-sm">Connect to load study sources for this book. <button className={action} type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {!data && !error && <p role="status" className="text-sm">Loading study sources…</p>}
    {data && <>
      {!!data.refs.length && <section className="space-y-2">
        <h4 className="font-semibold">Cross-references</h4>
        <div className="flex flex-wrap gap-2">{data.refs.slice(0, 12).map(target => <StudyReference key={target} value={target} open={open} />)}</div>
        {data.refs.length > 12 && <details><summary className="cursor-pointer py-2 text-sm">More cross-references</summary><div className="flex flex-wrap gap-2">{data.refs.slice(12).map(target => <StudyReference key={target} value={target} open={open} />)}</div></details>}
        <a href="https://crosswire.org/sword/modules/ModInfo.jsp?modName=TSK" target="_blank" rel="noreferrer" className="text-xs underline">Treasury of Scripture Knowledge</a>
      </section>}
      {data.words.some(Array.isArray) && <section className="space-y-2">
        <h4 className="font-semibold">Strong’s lookup <span className="text-sm font-normal">(KJV)</span></h4>
        <p className="leading-relaxed">{data.words.map((word, index) => typeof word === 'string' ? word.replace(/\s+/g, ' ') :
          <button key={index} type="button" className="min-h-9 underline decoration-dotted underline-offset-4" aria-pressed={selected?.index === index} onClick={() => setSelected({ index, numbers: word.slice(1) })}>{word[0]}</button>)}</p>
        {selected && <div aria-live="polite">
          {wordError ? <p>Connect to load this dictionary. <button type="button" className={action} onClick={() => setSelected({ ...selected })}>Retry</button></p>
            : !definitions ? <p>Loading definition…</p>
            : !definitions.length ? <p>No dictionary entry is available for this word.</p>
            : definitions.map(({ number, details: [headword, definition] }) => <div key={number} className="mb-2 rounded-xl border border-slate-300/60 p-3 text-sm"><strong>{number} · {headword}</strong><p className="mt-1">{definition.replace(/\n/g, ' ')}</p></div>)}
        </div>}
      </section>}
      {data.commentary && <details><summary className="cursor-pointer py-2 font-semibold">Matthew Henry’s Concise Commentary</summary><p className="whitespace-pre-wrap text-sm">{data.commentary}</p><a href="https://crosswire.org/sword/modules/ModInfo.jsp?modName=MHCC" target="_blank" rel="noreferrer" className="inline-block py-2 text-xs underline">Source on CrossWire</a></details>}
    </>}
    <a className="inline-block py-2 text-sm underline" href="https://www.blueletterbible.org/commentaries/tbs/" target="_blank" rel="noreferrer">Browse The Bible Says commentary online</a>
  </div>;
}
export function BibleTopics({ open }: { open: (ref: VerseRef) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ topic: string; reference: string }[] | null>(null);
  const [error, setError] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      const table = supabase.from('bible_topics').select('topic,reference').order('topic').limit(80);
      const { data, error } = await (submitted ? table.ilike('topic', `%${submitted.replace(/[\\%_]/g, '\\$&')}%`) : table);
      if (active) { setError(!!error); setResults(data ? [...new Map(data.map(item => [`${item.topic}:${item.reference}`, item])).values()] : []); }
    })().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [submitted, attempt]);
  return <div className="space-y-3">
    <form className="flex gap-2" onSubmit={event => { event.preventDefault(); setSubmitted(query.trim()); setAttempt(value => value + 1); }}>
      <input className="ui-input min-h-11 min-w-0 flex-1" aria-label="Search topical index" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search topical index" />
      <button className={action}>Find</button>
    </form>
    {error ? <p role="status">Topics are unavailable. Connect and retry.</p> : results === null ? <p role="status">Loading topics…</p> : results.length === 0 ? <p>No matching topics are installed.</p> : <ul className="space-y-2">
      {results.map(item => <li key={`${item.topic}:${item.reference}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-300/60 px-3 py-1"><span>{item.topic}</span><StudyReference value={item.reference} open={open} /></li>)}
    </ul>}
  </div>;
}
