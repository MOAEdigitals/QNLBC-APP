import { SheetDateField } from './SheetDateField';
import { SheetSelect } from './SheetSelect';
import React, { useEffect, useRef, useState } from 'react';
import { X, History, ArrowLeft } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import { loadAnnouncementAdmin, sendAnnouncement, cancelScheduledAnnouncement, type ScheduledAnnouncement, type AnnouncementRecipient, type AnnouncementHistory } from '../services/adminAnnouncements';
import { philippineScheduleISO } from '../utils/notificationSchedule';
const field = 'mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700';
export function AdminAnnouncements({ onBackHandlerChange }: { onBackHandlerChange?: (handler: (() => void) | null) => void }) {
  const [people, setPeople] = useState<AnnouncementRecipient[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledAnnouncement[]>([]);
  const [history, setHistory] = useState<AnnouncementHistory[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [scheduleMode, setScheduleMode] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);
  const lock = useRef(false);
  useBackLayer(!!search && !preview, () => { (document.activeElement as HTMLElement | null)?.blur(); setSearch(''); });
  // Retain the same request ID on uncertain responses; edits create a new request.
  const request = useRef<{ fingerprint: string; id: string; scheduledAt?: string } | null>(null);
  const refresh = async () => {
    setLoading(true);
    try {
      const result = await loadAnnouncementAdmin(); setPeople(result.recipients); setScheduled(result.scheduled || []); setHistory(result.history || []);
      setSelected(previous => previous.filter(id => result.recipients.some(person => person.id === id))); setError('');
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);
  // Settings owns the history layer. A nested history listener would consume its Back event.
  useEffect(() => {
    onBackHandlerChange?.(preview ? () => { if (!lock.current) setPreview(false); } : showHistory ? () => setShowHistory(false) : null);
    return () => onBackHandlerChange?.(null);
  }, [preview, showHistory, onBackHandlerChange]);
  useBackLayer(!onBackHandlerChange && showHistory, () => setShowHistory(false));
  const recipients = people.filter(person => selected.includes(person.id));
  const send = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    const ids = recipients.map(person => person.id).sort();
    const fingerprint = JSON.stringify([title.trim(), body.trim(), ids, scheduleMode, scheduleTime]);
    try {
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID(), scheduledAt: scheduleMode ? philippineScheduleISO(scheduleTime) : undefined };
      await sendAnnouncement(request.current.id, title, body, ids, request.current.scheduledAt);
      setPreview(false); setTitle(''); setBody(''); setSelected([]); request.current = null;
      setNotice(scheduleMode ? `Scheduled for ${scheduleTime.replace('T', ' ')} Philippine time for ${ids.length} accounts.` : `Sent to ${ids.length} ${ids.length === 1 ? 'account' : 'accounts'}. Phone pushes are queued for enabled devices.`);
      setScheduleTime(''); setScheduleMode(false);
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  const form = <>

    <label className="block text-sm font-medium">Title<input required maxLength={120} placeholder="Announcement title" className={field} value={title} onChange={e => { setTitle(e.target.value); setNotice(''); }} /></label>
    <label className="block text-sm font-medium">Message<textarea required maxLength={2000} rows={4} placeholder="Write your announcement…" className={field} value={body} onChange={e => { setBody(e.target.value); setNotice(''); }} /><span className="block text-right text-xs text-slate-500">{body.length}/2000</span></label>
    <div className="settings-section-divider grid gap-4 sm:grid-cols-2">
    <label className="block text-sm font-medium">Delivery<SheetSelect className={field} value={scheduleMode ? 'schedule' : 'now'} onChange={e => setScheduleMode(e.target.value === 'schedule')}><option value="now">Send now</option><option value="schedule">Schedule</option></SheetSelect></label>
    {scheduleMode && <label className="block text-sm font-medium">Date & time (PH)<SheetDateField required type="datetime-local" className={field} value={scheduleTime} onChange={e => setScheduleTime(e.target.value)} /></label>}
    </div>
    <fieldset className="settings-section-divider space-y-3"><legend className="font-semibold">Recipients · {recipients.length} selected</legend>
      <div className="flex flex-wrap gap-2"><button type="button" className="ui-secondary" disabled={loading} onClick={() => setSelected(people.map(person => person.id))}>Select all active users</button><button type="button" className="ui-secondary" onClick={() => setSelected([])}>Clear selection</button></div>
      <label className="block text-sm">Find member<span className="relative block"><input className={`${field} pr-12`} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or username" />{search && <button type="button" aria-label="Clear member search" onPointerDown={event => event.preventDefault()} onClick={() => setSearch('')} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400"><X className="h-4 w-4" /></button>}</span></label>
      <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700">
        {people.filter(person => `${person.name} ${person.username}`.toLowerCase().includes(search.trim().toLowerCase())).map(person => <label key={person.id} className="flex cursor-pointer items-center gap-3 py-3 pr-1"><span aria-hidden="true" className="settings-person-avatar shrink-0">{person.name.split(/\s+/).filter(Boolean).map(word => word[0]).slice(0,2).join('')}</span><span className="min-w-0 flex-1"><span className="block break-words font-medium">{person.name}</span><span className="member-account-username block text-slate-500">{person.username}</span></span><input type="checkbox" className="h-5 w-5 shrink-0 accent-blue-700" checked={selected.includes(person.id)} onChange={e => setSelected(previous => e.target.checked ? [...previous, person.id] : previous.filter(id => id !== person.id))} /></label>)}
        {!loading && !people.some(person => `${person.name} ${person.username}`.toLowerCase().includes(search.trim().toLowerCase())) && <p className="py-4 text-sm text-slate-500">No matching accounts.</p>}
      </div>
    </fieldset>
    <p className="text-xs text-slate-600 dark:text-slate-300">For the Android preview, aim for a title of about 40 characters and put the key point in the first sentence.</p>
    <button type="submit" className="ui-primary w-full" disabled={loading || !recipients.length || !title.trim() || !body.trim()}>Preview notification</button>
  </>;
  if (showHistory) return <section className="settings-content-card space-y-4">
    <div className="flex items-center gap-3"><button type="button" className="ui-secondary" aria-label="Back to announcement" onClick={() => setShowHistory(false)}><ArrowLeft className="h-4 w-4" /></button><h3 className="flex-1 font-semibold">Announcement history</h3><button type="button" className="ui-secondary" disabled={loading} onClick={() => void refresh()}>{loading ? 'Loading…' : 'Refresh'}</button></div>
    {error && <p role="alert" className="text-rose-600">{error}</p>}
    {!loading && !history.length && <p className="text-sm text-slate-500">No announcements yet.</p>}
    <div className="divide-y divide-slate-200 dark:divide-slate-700">{history.map(item => <article key={item.id} className="space-y-2 py-4">
      <h4 className="break-words font-semibold">{item.title}</h4><p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
      <p className="text-xs text-slate-500">{item.sender_name} · {new Date(item.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</p>
      <details className="text-sm"><summary className="cursor-pointer py-2">{item.recipients.length} recipients · {item.recipients.filter(person => person.read_at).length} read</summary><ul className="space-y-2">{item.recipients.map(person => <li key={person.id} className="flex justify-between gap-3"><span>{person.name}</span><span className="text-slate-500">{person.read_at ? 'Read' : 'Unread'}</span></li>)}</ul></details>
    </article>)}</div>
  </section>;
  return <section className="settings-content-card space-y-5">
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}
    {!preview && error && <p role="alert" className="text-rose-600">{error}</p>}
    <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">New announcement</h3><button type="button" className="ui-secondary flex items-center gap-2" onClick={() => { setShowHistory(true); void refresh(); }}><History className="h-4 w-4" />History</button></div>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); setError(''); try { if (scheduleMode) philippineScheduleISO(scheduleTime); setPreview(true); } catch (e) { setError((e as Error).message); } }}>{form}</form>
    {preview && <AnnouncementPreview title={title.trim()} body={body.trim()} recipients={recipients} busy={busy} error={error} scheduledFor={scheduleMode ? scheduleTime : undefined} onCancel={() => setPreview(false)} onSend={() => void send()} />}
    {!!scheduled.length && <section aria-label="Scheduled notifications" className="settings-section-divider space-y-3"><h3 className="font-semibold">Scheduled notifications ({scheduled.length})</h3><div className="divide-y divide-slate-200 dark:divide-slate-700">{scheduled.map(item => <div key={item.id} className="space-y-2 py-3"><p className="font-semibold">{item.title}</p><p className="text-sm whitespace-pre-wrap">{item.body}</p><p className="text-xs text-slate-500">{new Date(item.scheduled_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} · Philippine time · {item.recipient_count} accounts · {item.state}</p>{item.state === 'pending' && <button type="button" disabled={busy} className="ui-secondary" onClick={async () => { if (lock.current) return; lock.current = true; setBusy(true); setError(''); try { await cancelScheduledAnnouncement(item.id); setNotice('Scheduled notification cancelled.'); await refresh(); } catch (e) { setError((e as Error).message); } finally { lock.current = false; setBusy(false); } }}>Cancel scheduled notification</button>}</div>)}</div></section>}
  </section>;
}
function AnnouncementPreview({ title, body, recipients, busy, error, scheduledFor, onCancel, onSend }: { title: string; body: string; recipients: AnnouncementRecipient[]; busy: boolean; error: string; scheduledFor?: string; onCancel: () => void; onSend: () => void }) {
  return <div role="dialog" aria-modal="true" aria-labelledby="announcement-preview-title" className="ui-form-screen fixed inset-0 z-[195] flex flex-col bg-white dark:bg-slate-950" data-no-swipe>
    <header className="border-b border-slate-200 p-4 dark:border-slate-800"><h3 id="announcement-preview-title" className="text-lg font-semibold">Preview notification</h3></header>
    <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4"><div className="rounded-xl border border-indigo-300 bg-indigo-50 p-4 dark:bg-indigo-950/30"><h4 className="font-semibold break-words">{title}</h4><p className="mt-2 whitespace-pre-wrap break-words">{body}</p></div><p className="font-semibold">Send to {recipients.length} {recipients.length === 1 ? 'account' : 'accounts'}</p><ul className="space-y-1 text-sm">{recipients.map(person => <li key={person.id}>{person.name} ({person.username})</li>)}</ul><p className="text-xs text-slate-500">{scheduledFor ? `Scheduled for ${scheduledFor.replace('T', ' ')} Philippine time. Only selected accounts that are still active will receive it.` : 'This sends immediately to their inboxes. Android push delivery follows for enabled devices.'}</p>{error && <p role="alert" className="text-rose-600">{error}</p>}</div>
    <div className="ui-form-actions flex justify-end gap-3"><button type="button" className="ui-secondary" disabled={busy} onClick={onCancel}>Back to edit</button><button type="button" className="ui-primary" disabled={busy} onClick={onSend}>{busy ? 'Saving…' : scheduledFor ? 'Schedule notification' : `Send to ${recipients.length} ${recipients.length === 1 ? 'account' : 'accounts'}`}</button></div>
  </div>;
}
