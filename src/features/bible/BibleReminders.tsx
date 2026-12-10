import React, { useEffect, useRef, useState } from 'react';
import { confirmAction } from '../../services/appDialogs';
import type { AnnouncementRecipient } from '../../services/adminAnnouncements';
import { parseReference, referenceKey, type BibleText } from './model';
import { bilingualVerse, defaultBibleReminder, loadBibleRecipients, loadBibleReminder, saveBibleReminder, sendBibleVerse, type BibleLanguage, type BibleReminder } from './notifications';

const field = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900';
const action = 'ui-secondary min-h-11';

function Language({ value, change }: { value: BibleLanguage; change: (language: BibleLanguage) => void }) {
  return <label className="grid gap-1 text-sm">Language<select className={field} value={value} onChange={event => change(event.target.value as BibleLanguage)}>
    <option value="both">Tagalog and English</option><option value="tl">Tagalog (ADB)</option><option value="en">English (KJV)</option>
  </select></label>;
}

/** `daily`: the person's own daily-verse settings (shown in Settings → Notifications). `send`: the admin verse sender (shown in the Bible). */
export default function BibleReminders({ userId, isAdmin, books, show = 'all' }: { userId: string; isAdmin: boolean; books: Record<string, BibleText>; show?: 'all' | 'daily' | 'send' }) {
  const [settings, setSettings] = useState<BibleReminder>(defaultBibleReminder);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [recipients, setRecipients] = useState<AnnouncementRecipient[]>([]);
  const [recipientError, setRecipientError] = useState(false);
  const [audience, setAudience] = useState<'selected' | 'team'>('selected');
  const [selected, setSelected] = useState<string[]>([]);
  const [verse, setVerse] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [language, setLanguage] = useState<BibleLanguage>('both');
  const [sendStatus, setSendStatus] = useState('');
  const sendLock = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    let live = true;
    void loadBibleReminder(userId).then(value => {
      if (live) { setSettings(value); setReady(true); setMessage(''); }
    }, () => { if (live) { setReady(false); setMessage('Settings are unavailable. Connect and retry.'); } });
    if (isAdmin && show !== 'daily') void loadBibleRecipients().then(value => {
      if (live) { setRecipients(value); setRecipientError(false); }
    }, () => { if (live) setRecipientError(true); });
    return () => { live = false; };
  }, [userId, isAdmin, attempt, show]);

  const ref = parseReference(verse);
  const preview = ref ? bilingualVerse(books, ref) : null;
  const body = preview && [language !== 'en' ? `${preview.tl_label} (ADB)\n${preview.tl}` : '',
    language !== 'tl' ? `${preview.en_label} (KJV)\n${preview.en}` : ''].filter(Boolean).join('\n\n');
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (sendLock.current || !ref || !body || (audience === 'selected' && !selected.length)) return;
    sendLock.current = true;
    try {
      if (!await confirmAction(audience === 'team' ? 'Send this verse to the whole team?' : `Send this verse to ${selected.length} selected members?`)) return;
      const key = JSON.stringify([referenceKey(ref), language, body, adminMessage, audience, selected]);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const count = await sendBibleVerse(request.current.id, referenceKey(ref), language, body, adminMessage, audience === 'team' ? null : selected);
      setSendStatus(count ? `Verse queued for ${count} member${count === 1 ? '' : 's'}.` : 'No new messages were queued.');
    } catch { setSendStatus('Could not send the verse. Retry the same request.'); }
    finally { sendLock.current = false; }
  }

  return <div className="space-y-5">
    {show !== 'send' && <form className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800" onSubmit={async event => {
      event.preventDefault();
      if (!ready || busy) return;
      setBusy(true);
      try { await saveBibleReminder(userId, settings); setMessage('Daily verse settings saved.'); }
      catch { setMessage('Could not save settings. Try again.'); }
      finally { setBusy(false); }
    }}>
      <h2 className="font-bold">Daily verse</h2>
      <p className="text-sm text-slate-500">Reminders appear in Notifications and use Android push on registered devices.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={!ready} checked={settings.enabled} onChange={event => setSettings({ ...settings, enabled: event.target.checked })} />Daily reminder</label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm">Time (Manila)<input type="time" required disabled={!ready} className={field} value={settings.local_time} onChange={event => setSettings({ ...settings, local_time: event.target.value })} /></label>
        <Language value={settings.language} change={value => setSettings({ ...settings, language: value })} />
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {ready ? <button className={action} disabled={busy}>Save reminders</button> : <button type="button" className={action} onClick={() => setAttempt(value => value + 1)}>Retry loading</button>}
    </form>}
    {isAdmin && show !== 'daily' && <form className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800" onSubmit={send}>
      <h2 className="font-bold">Send a Bible verse</h2>
      <label className="grid gap-1 text-sm">Verse reference<input className={field} placeholder="Juan 3:16" value={verse} onChange={event => setVerse(event.target.value)} required /></label>
      <Language value={language} change={setLanguage} />
      {body && <p className="whitespace-pre-wrap rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">{body}</p>}
      <label className="grid gap-1 text-sm">Message<textarea className={field} value={adminMessage} maxLength={500} onChange={event => setAdminMessage(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Recipients<select className={field} value={audience} onChange={event => setAudience(event.target.value as typeof audience)}><option value="selected">Selected members</option><option value="team">Whole team</option></select></label>
      {audience === 'selected' && <fieldset className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
        <legend className="px-1 text-sm">Team members</legend>
        {recipientError && <button type="button" className={action} onClick={() => setAttempt(value => value + 1)}>Retry loading members</button>}
        {recipients.map(item => <label key={item.id} className="flex min-h-11 items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={selected.includes(item.id)} onChange={event => setSelected(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} />{item.name}
        </label>)}
      </fieldset>}
      {sendStatus && <p role="status" className="text-sm">{sendStatus}</p>}
      <button className={action} disabled={!body || (audience === 'selected' && !selected.length)}>Send now</button>
    </form>}
  </div>;
}
