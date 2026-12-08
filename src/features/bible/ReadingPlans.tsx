import React, { useState } from 'react';
import { referenceLabel, type VerseRef } from './model';
import { readingPlans, upgradePlanProgress, type PlanPassage } from './readingPlanCatalog';

function passageLabel({ book, startChapter, endChapter, startVerse, endVerse }: PlanPassage, language: string) {
  const start = referenceLabel({ book, chapter: startChapter, verse: startVerse ?? 1 }, language);
  if (startVerse === undefined && endVerse === undefined) {
    const chapter = start.replace(/:1$/, '');
    return startChapter === endChapter ? chapter : `${chapter}–${endChapter}`;
  }
  if (startChapter !== endChapter) return `${start}–${endChapter}${endVerse ? `:${endVerse}` : ''}`;
  return endVerse && endVerse !== startVerse ? `${start}–${endVerse}` : start;
}

export default function ReadingPlans({ userId, language, onOpen }: { userId: string; language: string; onOpen: (ref: VerseRef, title: string) => void }) {
  const key = `qnlbc-bible-plans:${userId}`;
  const [progress, setProgress] = useState<Record<string, number[]>>(() => {
    try { return upgradePlanProgress(JSON.parse(localStorage.getItem(key) ?? '{}')); }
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
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">{plan.name} <span className="text-sm font-normal text-slate-600 dark:text-slate-400">· {progress[plan.id]?.length ?? 0}/{plan.days.length} complete</span></summary>
      {plan.description && <p className="pb-2 text-sm text-slate-600 dark:text-slate-400">{plan.description}</p>}
      <ol className="divide-y divide-slate-200 dark:divide-slate-800">
        {plan.days.map(({ title, passages }, index) => {
          const [first] = passages;
          const open = (passage: PlanPassage) => onOpen({ book: passage.book, chapter: passage.startChapter, verse: passage.startVerse ?? 1 }, title);
          return <li key={index} className="flex items-start gap-2 py-1">
            <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
              <input aria-label={`Complete day ${index + 1}: ${title}`} type="checkbox" checked={progress[plan.id]?.includes(index) ?? false} onChange={() => toggle(plan.id, index)} />
            </label>
            {passages.length === 1 ? <button type="button" className="min-h-11 min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => open(first)}>
              <span className="block font-medium">{title}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400">Day {index + 1} · {passageLabel(first, language)}</span>
            </button> : <div className="min-w-0 flex-1 px-2 py-2">
              <span className="block font-medium">{title}</span>
              <span className="text-sm text-slate-600 dark:text-slate-400">Day {index + 1}</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {passages.map((passage, passageIndex) => <button key={passageIndex} type="button" className="ui-secondary min-h-11 text-sm" onClick={() => open(passage)}>{passageLabel(passage, language)}</button>)}
              </div>
            </div>}
          </li>;
        })}
      </ol>
    </details>)}
  </div>;
}
