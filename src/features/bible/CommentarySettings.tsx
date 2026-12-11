import React, { useState } from 'react';
import { commentaries, enabledCommentaries, setEnabledCommentaries } from './studyAssets';

/** Reading settings > Commentary: each account turns commentaries on or off for verse study (Marius, Dec 10).
 *  Moved from Settings into the reader's Reading settings sheet (Marius, Dec 11). */
export default function CommentarySettings({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(() => enabledCommentaries(userId));
  const toggle = (id: string, on: boolean) => {
    const next = commentaries.map(item => item.id).filter(item => item === id ? on : enabled.includes(item));
    setEnabled(next);
    setEnabledCommentaries(userId, next);
  };
  return <div className="space-y-3">
    <p className="text-sm text-slate-600 dark:text-slate-300">Choose which commentaries show when you tap Study on a verse. Turn on one, several, or all. Online-only ones need internet each time.</p>
    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
      {commentaries.map(item => <label key={item.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
        <span><span className="block text-sm font-semibold">{item.title}</span><span className="block text-xs text-slate-500 dark:text-slate-400">{item.covers}{item.online ? ' · Online only' : ' · Works offline'}</span></span>
        <input type="checkbox" className="size-5" checked={enabled.includes(item.id)} onChange={event => toggle(item.id, event.target.checked)} />
      </label>)}
    </div>
    {!enabled.length && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Commentary is off. Verse study shows the original words and cross-references only.</p>}
  </div>;
}
