import React, { useEffect, useState } from 'react';
import { supabase } from '../../supabase';
import { parseReference, referenceLabel, type VerseRef } from './model';

type Strong = { number: string; original: string; transliteration: string | null; definition: string };
type WordLink = { word_index: number; bible_strongs: Strong };
type VerseData = { refs: { target: string }[]; commentary: { source_id: string; body: string }[]; words: WordLink[] };
const cache = new Map<string, VerseData>();
const action = 'ui-secondary min-h-11';

function StudyReference({ value, open }: { value: string; open: (ref: VerseRef) => void }) {
  const ref = parseReference(value);
  return ref ? <button type="button" className={action} onClick={() => open(ref)}>{referenceLabel(ref)}</button> : null;
}

export function VerseStudy({ reference, version, text, open }: { reference: string; version: string; text: string; open: (ref: VerseRef) => void }) {
  const key = `${version}:${reference}`;
  const [data, setData] = useState(() => cache.get(key));
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    if (!data) void Promise.all([
      supabase.from('bible_cross_references').select('target').eq('reference', reference).limit(60),
      supabase.from('bible_commentary').select('source_id,body').eq('reference', reference).limit(20),
      supabase.from('bible_word_links').select('word_index,bible_strongs(number,original,transliteration,definition)').eq('reference', reference).eq('version', version).limit(200),
    ]).then(([refs, notes, words]) => {
      if (refs.error || notes.error || words.error) throw new Error();
      const result: VerseData = { refs: refs.data, commentary: notes.data, words: words.data as unknown as WordLink[] };
      cache.set(key, result);
      if (active) { setData(result); setError(false); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt, data, key, reference, version]);

  if (!data) return error
    ? <p role="status" className="text-sm">Study sources are unavailable. <button className={action} type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>
    : <p role="status" className="text-sm">Loading study sources…</p>;
  // word_index is zero-based among word tokens, excluding spaces and punctuation.
  const parts = text.split(/([\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*)/gu);
  const entries = data.words.filter(item => item.word_index === selected).map(item => item.bible_strongs);
  return <div className="space-y-3">
    {data.refs.length > 0 && <div><h4 className="font-semibold">Cross-references</h4><div className="flex flex-wrap gap-2">{[...new Set(data.refs.map(item => item.target))].map(target => <StudyReference key={target} value={target} open={open} />)}</div></div>}
    {data.words.length > 0 && <div>
      <h4 className="font-semibold">Strong’s lookup</h4>
      <p>{parts.map((part, index) => {
        const word = (index - 1) / 2;
        return index % 2 && data.words.some(entry => entry.word_index === word)
          ? <button key={index} type="button" className="min-h-9 px-1 underline decoration-dotted" aria-pressed={selected === word} onClick={() => setSelected(word)}>{part}</button>
          : <React.Fragment key={index}>{part}</React.Fragment>;
      })}</p>
      {entries.map(item => <div key={item.number} className="rounded-xl border border-slate-300/60 p-3"><strong>{item.number} · {item.original}{item.transliteration ? ` · ${item.transliteration}` : ''}</strong><p>{item.definition}</p></div>)}
    </div>}
    {data.commentary.length > 0 && <div><h4 className="font-semibold">Commentary</h4>{data.commentary.map(item => <div key={item.source_id} className="whitespace-pre-wrap text-sm">{item.body}</div>)}</div>}
    {!data.refs.length && !data.words.length && !data.commentary.length && <p className="text-sm">No optional study sources have been installed for this verse.</p>}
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
