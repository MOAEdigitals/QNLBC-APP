import React from 'react';
import type { UpcomingCardStatus } from '../utils/upcomingCards';

export function UpcomingBadge({ status }: { status?: UpcomingCardStatus | 'today' }) {
  // Only "Today" and "Next up" are shown; the second-card "Upcoming" badge was dropped (Marius, Dec 15).
  if (!status || status === 'upcoming') return null;
  return <span data-card-status={status} className="app-status-badge shrink-0 rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap font-bold bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
    {status === 'today' ? 'Today' : 'Next up'}
  </span>;
}
