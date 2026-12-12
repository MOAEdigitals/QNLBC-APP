import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, LayoutGrid, List } from 'lucide-react';
import type { VerseRef } from './model';
import { passageLabel, readingPlanStorageKey, readingPlans, setPlanDay, upgradePlanProgress, type PlanPassage } from './readingPlanCatalog';
import { useBackLayer } from '../../hooks/useBackLayer';
import { PlanIcon } from './planIcons';

// Layouts (Marius, Dec 11): the plans page is either "Today first" (list) or "Plan covers" (grid), switched by a
// toggle remembered per account. Opening a plan always shows its days as a grid of numbered circles.
type Layout = 'list' | 'grid';
type Plan = typeof readingPlans[number];
type Topic = 'Basics' | 'Jesus' | 'Worship' | 'Growing' | 'People' | 'Prophets' | 'Prayer' | 'Church' | 'Seasons';
const topics: Topic[] = ['Basics', 'Jesus', 'Worship', 'Growing', 'People', 'Prophets', 'Prayer', 'Church', 'Seasons'];
const planTopic: Record<string, Topic> = {
  john: 'Jesus', parables: 'Jesus', 'seven-words': 'Jesus', 'miracles-of-jesus': 'Jesus', gospels: 'Jesus',
  // One person over several days; grouped with the one-person-a-day Characters plans (Marius, Dec 12).
  joseph: 'People', moses: 'People', ruth: 'People', daniel: 'People', jonah: 'People', david: 'People',
  'characters-major': 'People', 'characters-minor': 'People', 'women-of-the-bible': 'People',
  prophets: 'Prophets', 'prophets-historical': 'Prophets', 'messianic-prophecies': 'Prophets',
  psalms: 'Prayer', prayer: 'Prayer', acts: 'Church', 'pauls-letters': 'Church', 'holy-week': 'Seasons', advent: 'Seasons',
  // Added Dec 12 (Marius): worship-team plans plus foundations every Christian should know.
  'new-believer-basics': 'Basics', 'what-we-believe': 'Basics', 'holy-spirit': 'Basics', 'baptism-communion': 'Basics', 'big-story-of-the-bible': 'Basics',
  'sermon-on-the-mount': 'Jesus', 'resurrection-great-commission': 'Seasons',
  'worship-spirit-truth': 'Worship', 'psalms-worship-leaders': 'Worship', 'levites-temple-musicians': 'Worship', 'names-of-god': 'Worship',
  'servant-leadership': 'Growing', 'fruit-of-the-spirit': 'Growing', 'proverbs-in-a-month': 'Growing', 'spiritual-habits': 'Growing',
  'family-relationships': 'Growing', 'money-work-generosity': 'Growing', 'sharing-your-faith': 'Growing', 'identity-in-christ': 'Growing', 'standing-firm': 'Growing',
  'spiritual-gifts': 'Church', 'the-church': 'Church',
};
const topicOf = (plan: Plan): Topic => planTopic[plan.id] ?? 'People';
// Lists keep plans of one topic together, so the Full Story plans sit beside the Characters plans.
// Overview plans lead their group (the Characters plans before the one-person Full Story plans).
const leadPlans = ['characters-major', 'characters-minor', 'women-of-the-bible'];
const lead = (plan: Plan) => { const index = leadPlans.indexOf(plan.id); return index < 0 ? leadPlans.length : index; };
const orderedPlans = [...readingPlans].sort((a, b) => topics.indexOf(topicOf(a)) - topics.indexOf(topicOf(b)) || lead(a) - lead(b));
// Section headings shown when the filter is All (Marius wants the plans list organized, Dec 12).
const topicHeading: Record<Topic, string> = {
  Basics: 'Foundations of the Faith', Jesus: 'The Life of Jesus', Worship: 'Worship', Growing: 'Christian Living', People: 'Bible People',
  Prophets: 'The Prophets', Prayer: 'Prayer', Church: 'The Church', Seasons: 'Seasons of the Church Year',
};
const byTopic = (plans: Plan[]) => topics.map(topic => [topic, plans.filter(plan => topicOf(plan) === topic)] as const).filter(([, list]) => list.length > 0);
// Cover colours by topic; ring is the progress colour drawn on that cover.
const topicStyle: Record<Topic, { cover: string; ring: string; solid: string }> = {
  Basics: { cover: 'from-emerald-700 to-emerald-900', ring: '#6ee7b7', solid: 'bg-emerald-700' },
  Worship: { cover: 'from-fuchsia-700 to-purple-900', ring: '#f0abfc', solid: 'bg-fuchsia-700' },
  Growing: { cover: 'from-lime-700 to-green-900', ring: '#bef264', solid: 'bg-lime-700' },
  Jesus: { cover: 'from-teal-700 to-teal-900', ring: '#5eead4', solid: 'bg-teal-700' },
  People: { cover: 'from-orange-700 to-rose-900', ring: '#fdba74', solid: 'bg-orange-700' },
  Prophets: { cover: 'from-violet-600 to-violet-900', ring: '#c4b5fd', solid: 'bg-violet-600' },
  Prayer: { cover: 'from-blue-600 to-blue-900', ring: '#93c5fd', solid: 'bg-blue-600' },
  Church: { cover: 'from-slate-600 to-slate-800', ring: '#cbd5e1', solid: 'bg-slate-600' },
  Seasons: { cover: 'from-rose-700 to-rose-900', ring: '#fda4af', solid: 'bg-rose-700' },
};
const layoutKey = (userId: string) => `qnlbc-bible-plan-layout:${userId}`;
const muted = 'text-slate-600 dark:text-slate-400';
const card = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131c31]';

function Chips({ value, options, onChange }: { value: string; options: string[]; onChange: (value: string) => void }) {
  return <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" data-no-swipe>
    {options.map(option => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}
      className={`min-h-9 shrink-0 rounded-full border px-3 text-sm ${value === option ? 'border-[#1d63ed] bg-[#1d63ed] text-white' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-[#131c31]'}`}>{option}</button>)}
  </div>;
}

function Bar({ value, className = 'bg-[#1d63ed] dark:bg-[#8bb0ff]', track = 'bg-slate-200 dark:bg-slate-700' }: { value: number; className?: string; track?: string }) {
  return <div className={`h-1.5 overflow-hidden rounded-full ${track}`}><div className={`h-full rounded-full ${className}`} style={{ width: `${Math.round(value * 100)}%` }} /></div>;
}

// showTitle is false when the app top bar already names the screen (opened from Profile).
export default function ReadingPlans({ userId, language, onOpen, showTitle = true }: { userId: string; language: string; onOpen: (ref: VerseRef, title: string) => void; showTitle?: boolean }) {
  const key = readingPlanStorageKey(userId);
  const [progress, setProgress] = useState<Record<string, number[]>>(() => {
    try { return upgradePlanProgress(JSON.parse(localStorage.getItem(key) ?? '{}')); }
    catch { return {}; }
  });
  const [layout, setLayoutState] = useState<Layout>(() => {
    try { return localStorage.getItem(layoutKey(userId)) === 'grid' ? 'grid' : 'list'; } catch { return 'list'; }
  });
  const [filter, setFilter] = useState('All');
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [notice, setNotice] = useState('');
  useBackLayer(openId !== null, () => setOpenId(null));

  function setLayout(next: Layout) {
    setLayoutState(next); setFilter('All');
    try { localStorage.setItem(layoutKey(userId), next); } catch { /* the toggle still works for this visit */ }
  }
  function setDay(id: string, index: number, done: boolean) {
    const next = setPlanDay(progress, id, index, done);
    setProgress(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setNotice(''); }
    catch { setNotice('This device could not save your reading progress.'); }
  }
  const isDone = (id: string, index: number) => progress[id]?.includes(index) ?? false;
  const doneCount = (plan: Plan) => new Set(progress[plan.id] ?? []).size;
  const nextDay = (plan: Plan) => { const index = plan.days.findIndex((_, day) => !isDone(plan.id, day)); return index < 0 ? 0 : index; };
  const openPassage = (passage: PlanPassage, title: string) => onOpen({ book: passage.book, chapter: passage.startChapter, verse: passage.startVerse ?? 1 }, title);
  function openPlan(plan: Plan) {
    setSelected(nextDay(plan)); setOpenId(plan.id);
  }
  useEffect(() => { if (openId) window.scrollTo({ top: 0 }); }, [openId]);

  // Started and not finished, most progress first (the first one is "Today").
  const started = useMemo(() => readingPlans
    .filter(plan => { const done = doneCount(plan); return done > 0 && done < plan.days.length; })
    .sort((a, b) => doneCount(b) / b.days.length - doneCount(a) / a.days.length), [progress]);

  const plan = readingPlans.find(item => item.id === openId);
  if (plan) {
    const style = topicStyle[topicOf(plan)];
    const done = doneCount(plan);
    const day = plan.days[selected] ?? plan.days[0];
    const dayDone = isDone(plan.id, selected);
    return <div className="space-y-4">
      {notice && <p role="alert">{notice}</p>}
      <header className={`relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white ${style.cover}`}>
        <PlanIcon planId={plan.id} strokeWidth={1.75} className="absolute -right-2 top-2 size-24 opacity-25" />
        <p className="text-xs font-semibold uppercase tracking-wider opacity-80">{topicOf(plan)} · {plan.days.length} days</p>
        <h2 className="mt-1 text-xl font-bold">{plan.name}</h2>
        {plan.description && <p className="mt-1 text-sm opacity-85">{plan.description}</p>}
        <div className="mt-3 flex items-center gap-3 text-sm"><div className="flex-1"><Bar value={done / plan.days.length} className="bg-white" track="bg-white/25" /></div><span>{done}/{plan.days.length} · {Math.round(done / plan.days.length * 100)}%</span></div>
      </header>
      <section aria-label="Days">
        <ol className="grid grid-cols-7 gap-1.5">
          {plan.days.map((item, index) => {
            const complete = isDone(plan.id, index);
            const current = index === selected;
            return <li key={index}><button type="button" aria-label={`Day ${index + 1}: ${item.title}${complete ? ', done' : ''}`} aria-pressed={current}
              onClick={() => current ? setDay(plan.id, index, !complete) : setSelected(index)}
              className={`grid aspect-square w-full place-items-center rounded-full border-2 text-sm font-semibold ${complete ? `${style.solid} border-transparent text-white` : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'} ${current ? 'ring-2 ring-[#1d63ed] ring-offset-2 ring-offset-white dark:ring-[#8bb0ff] dark:ring-offset-[#0a0f1d]' : ''}`}>
              {complete && !current ? <Check aria-hidden="true" className="size-4" /> : index + 1}
            </button></li>;
          })}
        </ol>
        <p className={`mt-2 text-xs ${muted}`}>Tap a day to see its reading. Tap it again to mark it done.</p>
      </section>
      <section className={`${card} space-y-3 p-4`} aria-label={`Day ${selected + 1}`}>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#1d63ed] dark:text-[#8bb0ff]">Day {selected + 1}</p>
          <h3 className="text-lg font-semibold">{day.title}</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {day.passages.map((passage, index) => <button key={index} type="button" className="ui-primary inline-flex min-h-11 items-center gap-2 text-sm" onClick={() => openPassage(passage, day.title)}>
            <BookOpen aria-hidden="true" className="size-4" />{passageLabel(passage, language)}</button>)}
        </div>
        <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 ${dayDone ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-200 dark:border-slate-700'}`}>
          <input aria-label={`Complete day ${selected + 1}: ${day.title}`} type="checkbox" className="size-5" checked={dayDone} onChange={() => setDay(plan.id, selected, !dayDone)} />
          <span className="text-sm font-medium">{dayDone ? 'Done' : 'Mark as done'}</span>
        </label>
      </section>
    </div>;
  }

  const toggle = <div role="group" aria-label="Layout" className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
    {([['list', List, 'Today first'], ['grid', LayoutGrid, 'Plan covers']] as const).map(([value, Icon, label]) =>
      <button key={value} type="button" aria-label={label} title={label} aria-pressed={layout === value} onClick={() => setLayout(value)}
        className={`grid size-9 place-items-center rounded-lg ${layout === value ? 'bg-[#1d63ed] text-white' : muted}`}><Icon aria-hidden="true" className="size-4" /></button>)}
  </div>;
  const heading = <div className="mb-3 flex items-center justify-between gap-2">
    {showTitle ? <h2 className="text-lg font-bold">Reading Plans</h2> : <p className={`text-sm ${muted}`}>{readingPlans.length} plans{started.length ? ` · ${started.length} in progress` : ''}</p>}{toggle}</div>;

  if (layout === 'grid') {
    const shown = orderedPlans.filter(item => filter === 'All' || (filter === 'In progress' ? started.includes(item) : topicOf(item) === filter));
    return <section>
      {heading}
      {notice && <p role="alert">{notice}</p>}
      <Chips value={filter} options={['All', ...(started.length ? ['In progress'] : []), ...topics]} onChange={setFilter} />
      {(filter === 'All' ? byTopic(shown) : [[null, shown] as const]).map(([topic, list]) => <div key={topic ?? 'shown'}>
      {topic && <h3 className={`mb-2 mt-5 text-xs font-semibold uppercase tracking-wider ${muted}`}>{topicHeading[topic]}</h3>}
      <div className={`${topic ? "" : "mt-3 "}grid grid-cols-2 gap-2.5`}>
        {list.map(item => {
          const style = topicStyle[topicOf(item)];
          const done = doneCount(item);
          const share = done / item.days.length;
          // Inline height: the app's 44px button minimum would otherwise win over a min-h class.
          return <button key={item.id} type="button" onClick={() => openPlan(item)} style={{ minHeight: '8.5rem' }}
            className={`relative flex flex-col justify-end overflow-hidden rounded-2xl bg-gradient-to-br p-3 text-left text-white ${style.cover}`}>
            <PlanIcon planId={item.id} strokeWidth={2} className="-ml-1 mb-auto size-16 shrink-0 pb-2 opacity-95" />
            {done > 0 && <span aria-hidden="true" className="absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full" style={{ background: `conic-gradient(${style.ring} ${share * 360}deg, rgba(255,255,255,.22) 0)` }}>
              <span className="grid size-7 place-items-center rounded-full bg-black/30 text-[10px] font-bold">{share >= 1 ? <Check className="size-3.5" /> : `${Math.round(share * 100)}%`}</span>
            </span>}
            <span className="text-sm font-semibold leading-tight">{item.name}</span>
            <span className="mt-0.5 text-xs opacity-85">{done >= item.days.length ? 'Finished' : done > 0 ? `Day ${nextDay(item) + 1} of ${item.days.length}` : `${item.days.length} days`}</span>
          </button>;
        })}
      </div>
      </div>)}
    </section>;
  }

  const [today, ...rest] = started;
  const todayIndex = today ? nextDay(today) : 0;
  const todayDay = today?.days[todayIndex];
  const others = orderedPlans.filter(item => !started.includes(item) && (filter === 'All' || topicOf(item) === filter));
  return <section className="space-y-4">
    <div className="-mb-1">{heading}</div>
    {notice && <p role="alert">{notice}</p>}
    {today && todayDay ? <div className="rounded-2xl bg-gradient-to-br from-[#1d63ed] to-[#5b3fd6] p-4 text-white">
      <button type="button" className="block w-full text-left" onClick={() => openPlan(today)}>
        <span className="block text-xs font-semibold uppercase tracking-wider opacity-80">Today · {today.name} · Day {todayIndex + 1}</span>
        <span className="mt-1 block text-lg font-bold">{todayDay.title}</span>
        <span className="block text-sm opacity-90">{todayDay.passages.map(passage => passageLabel(passage, language)).join(' · ')}</span>
      </button>
      <div className="mt-3"><Bar value={doneCount(today) / today.days.length} className="bg-white" track="bg-white/25" /></div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#1d3fa8]" onClick={() => openPassage(todayDay.passages[0], todayDay.title)}><BookOpen aria-hidden="true" className="size-4" />Read now</button>
        <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/50 px-4 text-sm font-semibold" onClick={() => setDay(today.id, todayIndex, true)}><Check aria-hidden="true" className="size-4" />Mark done</button>
      </div>
    </div> : <button type="button" onClick={() => openPlan(readingPlans[0])} className="block w-full rounded-2xl bg-gradient-to-br from-[#1d63ed] to-[#5b3fd6] p-4 text-left text-white">
      <span className="block text-xs font-semibold uppercase tracking-wider opacity-80">Start here</span>
      <span className="mt-1 block text-lg font-bold">{readingPlans[0].name}</span>
      <span className="block text-sm opacity-90">Pick a plan below, or start with this one.</span>
    </button>}
    {rest.length > 0 && <div>
      <h3 className={`mb-2 text-xs font-semibold uppercase tracking-wider ${muted}`}>Continue</h3>
      <div className="space-y-2">
        {rest.map(item => {
          const index = nextDay(item);
          const next = item.days[index];
          return <div key={item.id} className={`${card} flex items-center gap-1 p-1.5`}>
            <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
              <input aria-label={`Complete day ${index + 1}: ${next.title}`} type="checkbox" className="size-5" checked={false} onChange={() => setDay(item.id, index, true)} />
            </label>
            <button type="button" className="min-w-0 flex-1 rounded-xl px-1 py-1.5 text-left" onClick={() => openPlan(item)}>
              <span className="block truncate font-semibold">{item.name}</span>
              <span className={`block truncate text-sm ${muted}`}>Day {index + 1} · {passageLabel(next.passages[0], language)}</span>
              <span className="mt-1.5 block pr-2"><Bar value={doneCount(item) / item.days.length} /></span>
            </button>
          </div>;
        })}
      </div>
    </div>}
    <div>
      <h3 className={`mb-2 text-xs font-semibold uppercase tracking-wider ${muted}`}>Start a plan</h3>
      <Chips value={filter} options={['All', ...topics]} onChange={setFilter} />
      {(filter === 'All' ? byTopic(others) : [[null, others] as const]).map(([topic, list]) => <div key={topic ?? 'others'}>
      {topic && <h4 className="mt-4 text-sm font-bold">{topicHeading[topic]}</h4>}
      <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-800">
        {list.map(item => {
          const finished = doneCount(item) >= item.days.length;
          return <li key={item.id}><button type="button" onClick={() => openPlan(item)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
            <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${topicStyle[topicOf(item)].cover}`}><PlanIcon planId={item.id} strokeWidth={2.75} className="size-9" /></span>
            <span className="min-w-0 flex-1 font-medium">{item.name}</span>
            <span className={`shrink-0 text-sm ${finished ? 'text-emerald-600 dark:text-emerald-400' : muted}`}>{finished ? 'Finished' : `${item.days.length} days`}</span>
          </button></li>;
        })}
      </ul>
      </div>)}
    </div>
  </section>;
}
