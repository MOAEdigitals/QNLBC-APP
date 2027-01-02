import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, BookMarked, CalendarCheck, CheckCircle2, ChevronRight, FileText, HeartHandshake, ListMusic, Mic2, NotebookPen, Tags, Users } from 'lucide-react';
import { canSeeMinistryHelps } from '../features/ministry/access';
import { hasAccess, todoAccessKey } from '../features/access/access';
import type { ChoirEntry, Setlist, Song, SpecialNumberEntry, UserAccount } from '../types';
import type { SermonOutline } from '../features/sermons/model';
import { finishedPlans, nextPlanReading, passageLabel, readingPlanStorageKey, upgradePlanProgress } from '../features/bible/readingPlanCatalog';
import type { VerseRef } from '../features/bible/model';
import { philippineDate } from '../utils/serviceCompletion';
import { setlistDuties, sundaySetlist, upcomingSunday } from '../utils/thisSunday';
import { bibleDaysKey, bibleReadKey, bibleStreak, bibleVersesReadKey, versesReadCount, sundayChecklist, type ChecklistItem } from '../utils/sundayChecklist';
import type { AssignmentNotification } from '../services/assignmentNotifications';
import { notificationCopy, notificationDone } from '../utils/notificationPresentation';
import { isSupabaseConfigured } from '../supabase';
import { loadSermons } from '../features/sermons/data';

const DUTY_KINDS = new Set<AssignmentNotification['kind']>(['assigned', 'updated', 'practice']);
const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', day: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short' });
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
  onOpenSermons: () => void;
  onOpenNotepad: () => void;
  onOpenNotifications?: () => void;
  onOpenDuty: (item: AssignmentNotification) => void;
  /** Sunday checklist: the data it checks and where each unfinished item is fixed. */
  setlists: Setlist[];
  songs: Song[];
  /** null while Schedules data is not loaded; the special number checks wait for it. */
  specialNumbers: SpecialNumberEntry[] | null;
  choirEntries: ChoirEntry[] | null;
  /** Choir sub-tab; with an id that entry is shown, with a date the new choir song form opens for that Sunday. */
  onOpenChoir: (id?: string, newDate?: string) => void;
  /** Opens a setlist; `songs` are titles to point out (they scroll into view and pulse). */
  onOpenSetlist: (id: string, songs?: string[]) => void;
  onOpenSetlists: () => void;
  onOpenSongNumbers: () => void;
  onOpenSongNumber: (id: string, edit?: boolean) => void;
  onOpenNewSongNumber?: (date: string) => void;
  onOpenVerse: (ref: VerseRef, title: string) => void;
  /** Bible tools as Profile tiles. */
  onOpenBibleTool: (mode: 'My Study' | 'Topics' | 'Reading Plans') => void;
  /** Ministry Helps (pastors, preachers, admins): ceremonies, verses for occasions, ministry guides. */
  onOpenMinistryHelps?: () => void;
}

const sundayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

function readPlanProgress(userId: string): Record<string, number[]> {
  try { return upgradePlanProgress(JSON.parse(localStorage.getItem(readingPlanStorageKey(userId)) ?? '{}')); }
  catch { return {}; }
}

/** One tappable line of the This Sunday card. */
const SundayLine: React.FC<{ icon: React.ElementType; label: string; detail: string; onOpen?: () => void }> = ({ icon: Icon, label, detail, onOpen }) => {
  const body = <>
    <Icon aria-hidden="true" className="size-5 shrink-0 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{label}</span>
      <span className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{detail}</span>
    </span>
    {onOpen && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />}
  </>;
  return onOpen
    ? <button type="button" onClick={onOpen} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">{body}</button>
    : <div className="flex min-h-14 w-full items-center gap-3 px-3 py-2">{body}</div>;
};

/** The Profile tab's own page: who is signed in, their numbers, personal tools and upcoming duties. Settings sits behind the header gear. */

const lastSeen: { userId: string; sermons: SermonOutline[] | null; specialNumbers: SpecialNumberEntry[] | null; choir: ChoirEntry[] | null } = { userId: '', sermons: null, specialNumbers: null, choir: null };

export const ProfileHome: React.FC<ProfileHomeProps> = ({ currentUser, offline, notifications, onOpenBible, onOpenSermons, onOpenNotepad, onOpenNotifications, onOpenDuty, setlists, songs, specialNumbers, choirEntries, onOpenChoir, onOpenSetlist, onOpenSetlists, onOpenSongNumbers, onOpenSongNumber, onOpenNewSongNumber, onOpenVerse, onOpenBibleTool, onOpenMinistryHelps }) => {
  const name = currentUser.displayName || currentUser.username;
  const avatar = currentUser.avatar || currentUser.avatarUrl;
  const role = currentUser.role === 'admin' ? 'Admin' : 'Member';
  // My upcoming duties: every future setlist assignment (presider or song leader) with its date, all listed.
  const todayDate = philippineDate();
  const duties = useMemo(() => setlistDuties(setlists, [currentUser.displayName, currentUser.username], todayDate), [setlists, currentUser.displayName, currentUser.username, todayDate]);
  // Keep the last loaded data while Profile reloads, so checklist items don't blink away when you come back.
  const [sermons, setSermons] = useState<SermonOutline[] | null>(() => lastSeen.userId === currentUser.id ? lastSeen.sermons : null);
  useEffect(() => {
    if (offline || !isSupabaseConfigured()) return;
    let active = true;
    loadSermons().then(rows => { if (active) { setSermons(rows); lastSeen.userId = currentUser.id; lastSeen.sermons = rows; } }).catch(() => {});
    return () => { active = false; };
  }, [currentUser.id, offline]);

  const today = philippineDate();
  const sunday = upcomingSunday(today);
  const setlist = sundaySetlist(setlists, sunday);
  const reading = useMemo(() => nextPlanReading(readPlanProgress(currentUser.id)), [currentUser.id]);
  const verses = useMemo(() => {
    let study = null; let read: string[] = [];
    try { study = JSON.parse(localStorage.getItem(`qnlbc-bible-study:${currentUser.id}`) || 'null'); } catch { /* none yet */ }
    try { read = JSON.parse(localStorage.getItem(bibleVersesReadKey(currentUser.id)) || '[]'); } catch { /* none yet */ }
    return versesReadCount(Array.isArray(read) ? read : [], study);
  }, [currentUser.id]);
  const plansDone = useMemo(() => finishedPlans(readPlanProgress(currentUser.id)), [currentUser.id]);
  const streak = useMemo(() => { try { return bibleStreak(JSON.parse(localStorage.getItem(bibleDaysKey(currentUser.id)) || '[]'), today); } catch { return 0; } }, [currentUser.id, today]);
  const readBibleToday = useMemo(() => { try { return localStorage.getItem(bibleReadKey(currentUser.id)) === today; } catch { return false; } }, [currentUser.id, today]);
  if (lastSeen.userId !== currentUser.id) { lastSeen.userId = currentUser.id; lastSeen.sermons = null; lastSeen.specialNumbers = null; lastSeen.choir = null; }
  if (specialNumbers) lastSeen.specialNumbers = specialNumbers;
  if (choirEntries) lastSeen.choir = choirEntries;
  const checklist = sundayChecklist({
    sunday, setlist, songs, specialNumbers: offline ? null : specialNumbers ?? lastSeen.specialNumbers, choir: offline ? null : choirEntries ?? lastSeen.choir,
    hasOutline: offline || !sermons ? null : sermons.some(row => row.service_date === sunday),
    readBibleToday,
    readingHint: reading ? `${reading.planName} · Day ${reading.dayIndex + 1} · ${passageLabel(reading.passage, 'en')}` : undefined,
  });
  // Who sees which to-do items is chosen per person by the admin (Marius, Dec 12); admins see all.
  // The Bible reading reminder is personal, so everyone keeps it.
  const visibleChecklist = checklist.filter(item => { const key = todoAccessKey(item.id); return !key || hasAccess(currentUser, key); });
  const openItem = ({ action }: ChecklistItem) => {
    if (action.kind === 'setlists') onOpenSetlists();
    else if (action.kind === 'setlist') onOpenSetlist(action.id, action.songs);
    else if (action.kind === 'song-numbers') onOpenSongNumbers();
    else if (action.kind === 'song-number') onOpenSongNumber(action.id, action.edit);
    else if (action.kind === 'song-number-new') onOpenNewSongNumber?.(action.date);
    else if (action.kind === 'choir') onOpenChoir(undefined, action.date);
    else if (action.kind === 'choir-entry') onOpenChoir(action.id);
    else if (action.kind === 'outlines') onOpenSermons();
    else if (reading) onOpenVerse({ book: reading.passage.book, chapter: reading.passage.startChapter, verse: reading.passage.startVerse ?? 1 }, reading.title);
    else onOpenBible();
  };
  const itemIcon = (item: ChecklistItem) => item.id === 'bible' ? BookOpen : item.id === 'outline' ? FileText : item.id.startsWith('choir') ? Users : item.id.startsWith('sn') || item.id === 'special-number' ? Mic2 : ListMusic;

  const stats: Array<[string, number | string | null, () => void]> = [
    // Personal numbers (Marius, Dec 10): verses read (Dec 14: read or marked, each once), finished reading plans, Bible reading streak (no Duties count; the timeline below shows them).
    ['Verses', verses, () => onOpenBibleTool('My Study')],
    ['Plans', plansDone, () => onOpenBibleTool('Reading Plans')],
    ['Streak', streak, onOpenBible],
  ];
  // One grid of same-size rectangle tiles (icon and name, no caption). Order (Marius, Dec 10): Bible, Reading Plans, Topics / My Study, Notes (Notepad), Outlines.
  const tools: Array<[string, React.ElementType, () => void]> = [
    ['Bible', BookOpen, onOpenBible],
    ['Reading Plans', CalendarCheck, () => onOpenBibleTool('Reading Plans')],
    ['Topics', Tags, () => onOpenBibleTool('Topics')],
    ['My Study', BookMarked, () => onOpenBibleTool('My Study')],
    ['Notes', NotebookPen, onOpenNotepad],
    ['Outlines', FileText, onOpenSermons],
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
      <section aria-label="Sunday checklist" className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {visibleChecklist.length
          ? <>
            <h2 className="px-3 pt-3 text-sm font-bold text-slate-900 dark:text-white">To do for Sunday · {sundayFormat.format(new Date(`${sunday}T00:00:00Z`))}</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {visibleChecklist.map(item => <SundayLine key={item.id} icon={itemIcon(item)} label={item.label} detail={item.detail} onOpen={() => openItem(item)} />)}
            </div>
          </>
          : <p className="flex min-h-14 items-center gap-3 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white">
            <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-emerald-500" />All set for Sunday · {sundayFormat.format(new Date(`${sunday}T00:00:00Z`))}
          </p>}
      </section>
      <nav aria-label="Bible tools" className="grid grid-cols-3 gap-2">
        {tools.map(([label, Icon, open]) => (
          <button key={label} type="button" onClick={open} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-center dark:border-slate-800 dark:bg-slate-900">
            <Icon aria-hidden="true" className="size-5 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />
            <span className="text-sm font-semibold leading-tight text-slate-900 dark:text-white">{label}</span>
          </button>
        ))}
        {/* Ministry Helps (Marius, Dec 12): one full-width row under the six tiles, so the grid stays even. Pastors, preachers and admins only. */}
        {onOpenMinistryHelps && canSeeMinistryHelps(currentUser) && (
          <button type="button" onClick={onOpenMinistryHelps} className="col-span-3 flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left dark:border-slate-800 dark:bg-slate-900">
            <HeartHandshake aria-hidden="true" className="size-5 shrink-0 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-tight text-slate-900 dark:text-white">Ministry Helps</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">Ceremonies, verses for occasions, guides</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
          </button>
        )}
      </nav>
      <div id="profile-duties" className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">My upcoming duties</h2>
        </div>
        {duties.length === 0
          ? <p className="px-1 text-sm text-slate-500 dark:text-slate-400">No setlist assignments yet.</p>
          // A timeline, soonest at the top: role (plus the service's name unless it is the usual Sunday one), then date · countdown. The next duty has a filled dot.
          : <ol aria-label="Setlist assignments" className="ml-2 border-l-2 border-slate-200 dark:border-slate-800">
            {duties.map((item, index) => {
              const date = new Date(`${item.date}T12:00:00+08:00`);
              const days = Math.round((Date.parse(`${item.date}T00:00:00Z`) - Date.parse(`${todayDate}T00:00:00Z`)) / 86_400_000);
              const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
              const next = index === 0;
              return (
                <li key={item.setlistId} className="relative pl-5">
                  <span aria-hidden="true" className={`absolute -left-[7px] top-4 size-3 rounded-full border-2 ${next ? 'border-[var(--ui-primary)] bg-[var(--ui-primary)] ring-4 ring-[var(--ui-primary)]/20' : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'}`} />
                  <button type="button" onClick={() => onOpenSetlist(item.setlistId)} className="block w-full rounded-lg py-2.5 pr-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60">
                    <span className="block text-base font-semibold text-slate-900 dark:text-white">{[...item.roles, item.label].filter(Boolean).join(' · ')}</span>
                    <span className={`block text-sm ${next ? 'font-semibold text-[var(--ui-primary)] dark:text-[var(--ui-accent)]' : 'text-slate-500 dark:text-slate-400'}`}>
                      {weekdayFormat.format(date)}, {monthFormat.format(date)} {dayFormat.format(date)} · {when}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>}
      </div>
    </section>
  );
};
