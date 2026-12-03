import React from 'react';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { setlistReadiness, type ReadinessIssue } from '../utils/setlistDraft';
import type { Setlist, Song } from '../types';

export function SetlistReadiness({ setlist, songs, offline = false, onRepair, onClose }: { setlist: Setlist; songs: Song[]; offline?: boolean; onRepair?: (issue: ReadinessIssue) => void; onClose: () => void }) {
  const issues = setlistReadiness(setlist, songs, !offline);
  const rowLayout = 'grid min-h-11 w-full grid-cols-[minmax(0,3fr)_minmax(0,2fr)_0.75rem] items-center gap-x-2 py-3 text-left text-sm [overflow-wrap:anywhere]';
  return <BottomSheet open title="Setlist readiness" onClose={onClose}>
    <div className="px-4 pb-5">
      <p className="flex items-center gap-2 py-3 text-sm font-semibold">{issues.length ? <AlertCircle className="h-4 w-4 text-amber-500" /> : <CheckCircle className="h-4 w-4 text-emerald-500" />}{issues.length ? `${issues.length} to review` : 'Assignments, song counts, lyrics and Minus One tracks are ready'}</p>
      {issues.length > 0 && <ul className="divide-y divide-slate-200 dark:divide-slate-700">{issues.map((issue, index) => {
        const text = <><span>{issue.label}</span><span>{issue.detail}</span></>;
        return <li key={index}>{issue.repair && onRepair && !offline
          ? <button type="button" className={`${rowLayout} text-blue-700 dark:text-blue-300`} onClick={() => onRepair(issue)}>{text}<span aria-hidden="true">›</span></button>
          : <div className={rowLayout}>{text}</div>}</li>;
      })}</ul>}
    </div>
  </BottomSheet>;
}
