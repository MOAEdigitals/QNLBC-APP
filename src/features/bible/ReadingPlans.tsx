import React, { useState } from 'react';
import { referenceLabel, type VerseRef } from './model';
import { readingPlans } from './readingPlanCatalog';

export default function ReadingPlans({ userId, language, onOpen }: { userId: string; language: string; onOpen: (ref: VerseRef, title: string) => void }) {
  const key = `qnlbc-bible-plans:${userId}`;
  const [progress, setProgress] = useState<Record<string, number[]>>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}'); }
    catch { return {}; }
  });
  const [notice, setNotice] = useState('');
  function toggle(id: string, index: number) {
    const previous = progress[id] ?? [];
    const next = { ...progress, [id]: previous.includes(index) ? previous.filter(day => day !== index) : [...previous, index] };
    setProgress(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setNotice(''); }
    catch { setNotice('This device could not save your reading progress.'); }
  }
  return <div className="space-y-4">
    {notice && <p role="alert">{notice}</p>}
    {readingPlans.map(plan => <details key={plan.id} className="rounded-2xl border border-slate-200 px-4 dark:border-slate-800">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">{plan.name} <span className="text-sm font-normal text-slate-600 dark:text-slate-400">· {progress[plan.id]?.length ?? 0}/{plan.readings.length} complete</span></summary>
      <ol className="divide-y divide-slate-200 dark:divide-slate-800">
        {plan.readings.map(([title, book, chapter, first, last], index) => {
          const ref = { book, chapter, verse: first ?? 1 };
          const label = referenceLabel(ref, language);
          const passage = first === undefined ? label.replace(/:1$/, '') : last ? `${label}–${last}` : label;
          return <li key={index} className="flex items-center gap-2 py-1">
            <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
              <input aria-label={`Complete day ${index + 1}: ${title}`} type="checkbox" checked={progress[plan.id]?.includes(index) ?? false} onChange={() => toggle(plan.id, index)} />
            </label>
            <button type="button" className="min-h-11 min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => onOpen(ref, title)}>
              <span className="block font-medium">{title}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400">Day {index + 1} · {passage}</span>
            </button>
          </li>;
        })}
      </ol>
    </details>)}
  </div>;
}
