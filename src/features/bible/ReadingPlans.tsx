import React, { useState } from 'react';
import { referenceLabel, type VerseRef } from './model';

const plans = [
  { id: 'john', name: '21 Days in John', chapters: Array.from({ length: 21 }, (_, index) => ({ book: 'JHN', chapter: index + 1, verse: 1 })) },
  { id: 'psalms', name: '7 Psalms for Prayer', chapters: [23, 27, 46, 51, 91, 103, 121].map(chapter => ({ book: 'PSA', chapter, verse: 1 })) },
];

export default function ReadingPlans({ userId, onOpen }: { userId: string; onOpen: (ref: VerseRef) => void }) {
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
    {plans.map(plan => <details key={plan.id} className="rounded-2xl border border-slate-200 px-4 dark:border-slate-800">
      <summary className="cursor-pointer py-3 font-semibold">{plan.name} <span className="text-sm font-normal text-slate-500">· {progress[plan.id]?.length ?? 0}/{plan.chapters.length} complete</span></summary>
      <ol className="divide-y divide-slate-200 dark:divide-slate-800">
        {plan.chapters.map((ref, index) => <li key={index} className="flex items-center justify-between gap-2">
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={progress[plan.id]?.includes(index) ?? false} onChange={() => toggle(plan.id, index)} />Day {index + 1}</label>
          <button type="button" className="ui-secondary min-h-11" onClick={() => onOpen(ref)}>{referenceLabel(ref).replace(/:1$/, '')}</button>
        </li>)}
      </ol>
    </details>)}
  </div>;
}
