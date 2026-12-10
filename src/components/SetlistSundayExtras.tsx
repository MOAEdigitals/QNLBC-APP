import React, { useMemo } from 'react';
import { Cake, FileText, Heart } from 'lucide-react';
import type { AnniversaryCelebrant, BirthdayCelebrant } from '../types';
import { parseDate } from '../utils/dateUtils';
import { weekCelebrants } from '../utils/thisSunday';

/** Under a Sunday setlist: Pastor's outline for that date (for the AVP) and that week's celebrants (for the presider). */
export const SetlistSundayExtras: React.FC<{
  date: string;
  outlineId?: string;
  birthdays: BirthdayCelebrant[];
  anniversaries: AnniversaryCelebrant[];
  onOpenOutline?: (id: string) => void;
  onOpenCelebrants?: () => void;
}> = ({ date, outlineId, birthdays, anniversaries, onOpenOutline, onOpenCelebrants }) => {
  const celebrants = useMemo(() => weekCelebrants(birthdays, anniversaries, parseDate(date)), [birthdays, anniversaries, date]);
  const people = [
    ...celebrants.birthdays.map(item => ({ id: item.id, name: item.name, icon: Cake })),
    ...celebrants.anniversaries.map(item => ({ id: item.id, name: item.title, icon: Heart })),
  ];
  if (!outlineId && !people.length) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-slate-200/60 pt-3 dark:border-slate-800/60" data-setlist-sunday-extras>
      {outlineId && onOpenOutline && (
        <button type="button" className="ui-secondary inline-flex min-h-11 items-center justify-center gap-2 self-start" onClick={() => onOpenOutline(outlineId)}>
          <FileText aria-hidden="true" className="size-4" /> Sermon outline
        </button>
      )}
      {people.length > 0 && (
        <button type="button" onClick={onOpenCelebrants} disabled={!onOpenCelebrants} aria-label={`Celebrants this week: ${people.map(person => person.name).join(', ')}`}
          className="flex min-h-11 w-full flex-col items-start gap-1 rounded-xl border border-slate-200 px-3 py-2 text-left dark:border-slate-700">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Celebrants this week</span>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-900 dark:text-white">
            {people.map(({ id, name, icon: Icon }) => <span key={id} className="inline-flex items-center gap-1"><Icon aria-hidden="true" className="size-3.5 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />{name}</span>)}
          </span>
        </button>
      )}
    </div>
  );
};
