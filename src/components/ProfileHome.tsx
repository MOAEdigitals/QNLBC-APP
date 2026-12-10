import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FileText, NotebookPen } from 'lucide-react';
import type { UserAccount } from '../types';
import type { AssignmentNotification } from '../services/assignmentNotifications';
import { notificationCopy, notificationDone } from '../utils/notificationPresentation';
import { supabase, isSupabaseConfigured } from '../supabase';
import { loadSermons } from '../features/sermons/data';

const DUTY_KINDS = new Set<AssignmentNotification['kind']>(['assigned', 'updated', 'practice']);
const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short' });

/** Upcoming duties from the person's own assignment notices: newest notice per duty, soonest first. */
export function upcomingDuties(items: AssignmentNotification[], now = Date.now()): AssignmentNotification[] {
  const latest = new Map<string, AssignmentNotification>();
  for (const item of items) {
    if (!item.service_date) continue;
    // One entry per duty: a later 'removed' notice cancels earlier assignment and reminder notices.
    const key = `${item.special_number_id || item.setlist_id || item.activity_id || item.id}:${item.slot ?? ''}`;
    const known = latest.get(key);
    if (!known || known.created_at < item.created_at) latest.set(key, item);
  }
  return [...latest.values()]
    .filter(item => DUTY_KINDS.has(item.kind) && !notificationDone(item, now))
    .sort((a, b) => (a.service_date ?? '').localeCompare(b.service_date ?? '') || a.created_at.localeCompare(b.created_at));
}

interface ProfileHomeProps {
  currentUser: UserAccount;
  offline?: boolean;
  notifications: AssignmentNotification[];
  onOpenBible: () => void;
  /** Opens the Bible's My Study list filtered to saved (collection) verses. */
  onOpenSavedVerses: () => void;
  onOpenSermons: () => void;
  onOpenNotepad: () => void;
  onEditProfile: () => void;
  onOpenNotifications?: () => void;
  onOpenDuty: (item: AssignmentNotification) => void;
}

/** The Profile tab's own page: who is signed in, their numbers, personal tools and upcoming duties. Settings sits behind the header gear. */
export const ProfileHome: React.FC<ProfileHomeProps> = ({ currentUser, offline, notifications, onOpenBible, onOpenSavedVerses, onOpenSermons, onOpenNotepad, onEditProfile, onOpenNotifications, onOpenDuty }) => {
  const name = currentUser.displayName || currentUser.username;
  const avatar = currentUser.avatar || currentUser.avatarUrl;
  const role = currentUser.role === 'admin' ? 'Admin' : 'Member';
  const duties = useMemo(() => upcomingDuties(notifications), [notifications]);
  const [outlines, setOutlines] = useState<number | null>(null);
  const [savedVerses, setSavedVerses] = useState<number | null>(null);
  useEffect(() => {
    if (offline || !isSupabaseConfigured()) return;
    let active = true;
    loadSermons().then(rows => { if (active) setOutlines(rows.filter(row => row.author_id === currentUser.id).length); }).catch(() => {});
    void Promise.resolve(supabase.from('bible_saved_verses').select('*', { count: 'exact', head: true }).eq('user_id', currentUser.id))
      .then(({ count, error }) => { if (active && !error) setSavedVerses(count ?? 0); }).catch(() => {});
    return () => { active = false; };
  }, [currentUser.id, offline]);

  const stats: Array<[string, number | null, () => void]> = [
    ['Duties', offline ? null : duties.length, () => onOpenNotifications?.()],
    ['Outlines', outlines, onOpenSermons],
    ['Verses', savedVerses, onOpenSavedVerses],
  ];
  const tools: Array<[string, string, React.ElementType, () => void]> = [
    ['Bible', 'Read', BookOpen, onOpenBible],
    ['Outlines', 'Sermons', FileText, onOpenSermons],
    ['Notepad', 'My notes', NotebookPen, onOpenNotepad],
  ];
  return (
    <section aria-label="Profile" className="ui-revamp profile-page max-w-3xl mx-auto space-y-5 pb-6">
      <div className="flex items-center gap-5 px-1">
        <div className="size-20 shrink-0 overflow-hidden rounded-full bg-[var(--ui-primary)] text-white grid place-items-center text-3xl font-bold ring-2 ring-[var(--ui-primary)] ring-offset-2 ring-offset-white dark:ring-offset-[#0a0f1d]">
          {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <span>{name.substring(0, 1).toUpperCase()}</span>}
        </div>
        <div className="grid flex-1 grid-cols-3 text-center">
          {stats.map(([label, value, open]) => (
            <button key={label} type="button" onClick={open} aria-label={`${label}: ${value ?? 'not loaded'}`} className="flex min-h-11 flex-col items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
              <span className="text-lg font-bold text-slate-900 dark:text-white">{value ?? '–'}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="px-1">
        <p className="text-base font-semibold text-slate-900 dark:text-white">{name}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{role} · QNLBC Music Ministry</p>
      </div>
      {/* Notifications live in the header bell only; no second button here. */}
      <button type="button" className="ui-secondary w-full" onClick={onEditProfile}>Edit profile</button>
      <nav aria-label="My tools" className="grid grid-cols-3 gap-2">
        {tools.map(([label, hint, Icon, open]) => (
          <button key={label} type="button" onClick={open} className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
            <Icon aria-hidden="true" className="size-6 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">{label}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{hint}</span>
          </button>
        ))}
      </nav>
      {!offline && <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">My upcoming duties</h2>
          {onOpenNotifications && duties.length > 3 && <button type="button" className="min-h-11 text-sm text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" onClick={onOpenNotifications}>See all</button>}
        </div>
        {duties.length === 0
          ? <p className="px-1 text-sm text-slate-500 dark:text-slate-400">No upcoming duties.</p>
          : duties.slice(0, 3).map(item => {
            const copy = notificationCopy(item, new Date());
            const date = new Date(`${item.service_date}T12:00:00+08:00`);
            return (
              <button key={item.id} type="button" onClick={() => onOpenDuty(item)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left dark:border-slate-800 dark:bg-slate-900">
                <span className="w-10 shrink-0 border-r border-slate-200 pr-3 text-center dark:border-slate-800">
                  <span className="block text-lg font-bold text-slate-900 dark:text-white">{dayFormat.format(date)}</span>
                  <span className="block text-[10px] uppercase text-slate-500 dark:text-slate-400">{monthFormat.format(date)}</span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{copy.title}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{copy.body}</span>
                </span>
              </button>
            );
          })}
      </div>}
    </section>
  );
};
