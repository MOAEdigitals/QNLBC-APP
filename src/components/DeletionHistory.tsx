import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { confirmAction } from '../services/appDialogs';
import { fetchDeletionLog, restoreDeletedItem, type DeletionLogEntry } from '../services/supabaseData';

// Delete history (Marius, Dec 14): admins see what was deleted, who deleted it and when, and can bring it back.
export const DELETION_KIND_LABELS: Record<string, string> = {
  songs: 'Song',
  setlists: 'Setlist',
  special_numbers: 'Special number',
  choir_entries: 'Choir',
  practice_entries: 'Practice',
  birthdays: 'Birthday',
  anniversaries: 'Anniversary',
  visitors: 'Visitor',
  recognitions: 'Celebrant',
  church_activities: 'Activity',
  sermon_outlines: 'Sermon outline',
};

export function formatDeletedWhen(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, now)) return `Today, ${time}`;
  if (sameDay(date, yesterday)) return `Yesterday, ${time}`;
  return `${date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })}, ${time}`;
}

export function DeletionHistory() {
  const [rows, setRows] = useState<DeletionLogEntry[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [kind, setKind] = useState('all');

  const load = useCallback(async () => {
    setError('');
    try { setRows(await fetchDeletionLog()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load delete history.'); setRows(current => current ?? []); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const kinds = useMemo(() => Array.from(new Set((rows ?? []).map(row => row.tableName))), [rows]);
  const visible = (rows ?? []).filter(row => kind === 'all' || row.tableName === kind);

  const restore = async (row: DeletionLogEntry) => {
    if (busyId) return;
    const what = row.label || DELETION_KIND_LABELS[row.tableName] || 'this item';
    if (!(await confirmAction(`Restore “${what}”?`))) return;
    setBusyId(row.id); setError(''); setNotice('');
    try {
      await restoreDeletedItem(row.id);
      setNotice(`${what} is back. Refresh the tab to see it.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not restore this item.'); }
    finally { setBusyId(null); }
  };

  return <section className="space-y-4" aria-label="Delete history">
    <p className="text-sm text-slate-500 dark:text-slate-400">Everything deleted in the app, who deleted it and when. Admins can restore an item.</p>
    {kinds.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Filter delete history">
      {['all', ...kinds].map(id => <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}
        className={`min-h-9 rounded-full border px-3 text-sm ${kind === id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300'}`}>
        {id === 'all' ? 'All' : DELETION_KIND_LABELS[id] || id}
      </button>)}
    </div>}
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-600">{notice}</p>}
    {rows === null && <p role="status" className="text-sm text-slate-500">Loading delete history…</p>}
    {rows !== null && !visible.length && !error && <p className="text-sm text-slate-500">Nothing has been deleted yet.</p>}
    {!!visible.length && <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
      {visible.map(row => <li key={row.id} className="flex items-start gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{DELETION_KIND_LABELS[row.tableName] || row.tableName}</p>
          <p className="break-words font-semibold">{row.label || 'Untitled'}</p>
          <p className="text-sm text-slate-600 dark:text-slate-300">Deleted by {row.deletedByName || 'Unknown'} · {formatDeletedWhen(row.deletedAt)}</p>
          {row.restoredAt && <p className="text-sm text-emerald-700 dark:text-emerald-400">Restored{row.restoredByName ? ` by ${row.restoredByName}` : ''} · {formatDeletedWhen(row.restoredAt)}</p>}
        </div>
        {!row.restoredAt && <button type="button" disabled={busyId !== null} onClick={() => void restore(row)} aria-label={`Restore ${row.label || 'item'}`}
          className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50 dark:border-slate-600">
          <RotateCcw className="h-4 w-4" />{busyId === row.id ? 'Restoring…' : 'Restore'}
        </button>}
      </li>)}
    </ul>}
  </section>;
}
