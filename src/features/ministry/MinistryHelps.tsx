import React, { Suspense, useMemo, useState } from 'react';
import { BookOpen, ChevronRight, Copy, MonitorPlay, Share2 } from 'lucide-react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useHeaderSearch } from '../../components/HeaderSearch';
import { copyWithFeedback } from '../../services/clipboard';
import { parseReference, type VerseRef } from '../bible/model';
import { allPages, ceremonies, guides, matchesQuery, occasions, pageHtml, pageText, type HelpPage, type HelpsLanguage } from './content';

const OutlineProjection = React.lazy(() => import('../sermons/OutlineProjection'));

const languageKey = (userId: string) => `qnlbc-ministry-helps-language:${userId}`;
const readLanguage = (userId: string): HelpsLanguage => { try { return localStorage.getItem(languageKey(userId)) === 'tl' ? 'tl' : 'en'; } catch { return 'en'; } };

const card = 'overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';
const groupLabel = 'px-1 pb-1.5 pt-1 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400';

/** A tap-able Bible reference that opens the verse in the Bible tab. */
const RefButton: React.FC<{ reference: string; onOpenVerse: (ref: VerseRef, title: string) => void }> = ({ reference, onOpenVerse }) => {
  const ref = parseReference(reference);
  if (!ref) return <span className="text-sm text-slate-600 dark:text-slate-300">{reference}</span>;
  return (
    <button type="button" onClick={() => onOpenVerse(ref, reference)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--ui-primary)]/10 px-3 text-sm font-semibold text-[var(--ui-primary)] hover:bg-[var(--ui-primary)]/20 dark:bg-[var(--ui-accent)]/15 dark:text-[var(--ui-accent)]">
      <BookOpen aria-hidden="true" className="size-3.5" />{reference}
    </button>
  );
};

/** Ministry Helps (Marius, Dec 12): the "back section" of a pastor's Bible. Ceremonies, verses for occasions, ministry guides; English and Tagalog. */
export default function MinistryHelps({ userId, onOpenVerse }: { userId: string; onOpenVerse: (ref: VerseRef, title: string) => void }) {
  const [language, setLanguageState] = useState<HelpsLanguage>(() => readLanguage(userId));
  const setLanguage = (next: HelpsLanguage) => { setLanguageState(next); try { localStorage.setItem(languageKey(userId), next); } catch { /* private mode */ } };
  const [openId, setOpenId] = useState<string | null>(null);
  const [occasionId, setOccasionId] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [query, setQuery] = useState('');
  const page = allPages.find(item => item.id === openId) ?? null;
  useBackLayer(Boolean(page), () => { setOpenId(null); setPresenting(false); });
  const searchLabel = language === 'tl' ? 'Maghanap sa Ministry Helps' : 'Search Ministry Helps';
  useHeaderSearch(page ? null : { value: query, onChange: setQuery, placeholder: searchLabel, label: searchLabel });

  const shownCeremonies = useMemo(() => ceremonies.filter(item => matchesQuery(item, query)), [query]);
  const shownGuides = useMemo(() => guides.filter(item => matchesQuery(item, query)), [query]);
  const shownOccasions = useMemo(() => occasions.filter(item => matchesQuery(item, query)), [query]);
  const occasion = shownOccasions.find(item => item.id === occasionId) ?? null;

  const languageSwitch = (
    <div role="radiogroup" aria-label="Language" className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-0.5 text-sm dark:border-slate-800 dark:bg-slate-900">
      {([['en', 'English'], ['tl', 'Tagalog']] as const).map(([value, label]) => (
        <button key={value} type="button" role="radio" aria-checked={language === value} onClick={() => setLanguage(value)}
          className={`min-h-9 rounded-full px-4 font-semibold ${language === value ? 'bg-[var(--ui-primary)] text-white' : 'text-slate-600 dark:text-slate-300'}`}>{label}</button>
      ))}
    </div>
  );

  if (page) {
    const share = async () => {
      const text = pageText(page, language);
      if (navigator.share) { try { await navigator.share({ title: page.title[language], text }); return; } catch (error) { if ((error as Error)?.name === 'AbortError') return; } }
      await copyWithFeedback(text, 'Copied.');
    };
    return (
      <section aria-label={page.title.en} className="ui-revamp mx-auto max-w-3xl pb-6">
        <div className="flex flex-wrap items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{page.title[language]}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">{page.title[language === 'en' ? 'tl' : 'en']} · {page.meta[language]}</p>
          </div>
          {languageSwitch}
        </div>
        <div className="mt-3 flex gap-2 px-1">
          {([['Present', MonitorPlay, () => setPresenting(true)], ['Copy', Copy, () => void copyWithFeedback(pageText(page, language), 'Copied.')], ['Share', Share2, () => void share()]] as const).map(([label, Icon, action]) => (
            <button key={label} type="button" onClick={action} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <Icon aria-hidden="true" className="size-4 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />{label}
            </button>
          ))}
        </div>
        <ol className="mt-4 space-y-4">
          {page.steps.map((step, index) => (
            <li key={index} className="flex gap-3">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--ui-primary)] text-sm font-bold text-white">{index + 1}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">{step.title[language]}</h2>
                {step.say && <blockquote className="rounded-lg border-l-4 border-[var(--ui-primary)] bg-slate-50 px-3 py-2 text-[15px] italic leading-relaxed text-slate-800 dark:border-[var(--ui-accent)] dark:bg-slate-900 dark:text-slate-100">{step.say[language]}</blockquote>}
                {step.body && <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">{step.body[language]}</p>}
                {step.refs?.length ? <div className="flex flex-wrap gap-1.5 pt-0.5">{step.refs.map(reference => <RefButton key={reference} reference={reference} onOpenVerse={onOpenVerse} />)}</div> : null}
              </div>
            </li>
          ))}
        </ol>
        {presenting && <Suspense fallback={null}><OutlineProjection title={page.title[language]} preacher={page.meta[language]} renderedHtml={pageHtml(page, language)} onClose={() => setPresenting(false)} /></Suspense>}
      </section>
    );
  }

  const list = (items: HelpPage[]) => (
    <div className={`${card} divide-y divide-slate-200 dark:divide-slate-800`}>
      {items.map(item => (
        <button key={item.id} type="button" onClick={() => setOpenId(item.id)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-slate-900 dark:text-white">{item.title[language]}</span>
            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{item.title[language === 'en' ? 'tl' : 'en']}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
        </button>
      ))}
    </div>
  );
  const nothing = !shownCeremonies.length && !shownGuides.length && !shownOccasions.length;
  return (
    <section aria-label="Ministry Helps" className="ui-revamp mx-auto max-w-3xl space-y-4 pb-6">
      <div className="flex justify-end">{languageSwitch}</div>
      {nothing && <p className="px-1 text-sm text-slate-500 dark:text-slate-400">{language === 'tl' ? 'Walang nahanap.' : 'Nothing found.'}</p>}
      {shownCeremonies.length > 0 && <div><h2 className={groupLabel}>{language === 'tl' ? 'Mga Seremonya' : 'Ceremonies'}</h2>{list(shownCeremonies)}</div>}
      {shownOccasions.length > 0 && <div>
        <h2 className={groupLabel}>{language === 'tl' ? 'Mga talata para sa okasyon' : 'Verses for occasions'}</h2>
        <div className="flex flex-wrap gap-2">
          {shownOccasions.map(item => (
            <button key={item.id} type="button" aria-expanded={occasionId === item.id} onClick={() => setOccasionId(current => current === item.id ? null : item.id)}
              className={`min-h-9 rounded-full border px-3.5 text-sm font-semibold ${occasionId === item.id ? 'border-[var(--ui-primary)] bg-[var(--ui-primary)] text-white' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'}`}>{item.title[language]}</button>
          ))}
        </div>
        {occasion && <div className={`${card} mt-2 flex flex-wrap gap-1.5 p-3`}>{occasion.refs.map(reference => <RefButton key={reference} reference={reference} onOpenVerse={onOpenVerse} />)}</div>}
      </div>}
      {shownGuides.length > 0 && <div><h2 className={groupLabel}>{language === 'tl' ? 'Gabay sa ministeryo' : 'Ministry guides'}</h2>{list(shownGuides)}</div>}
    </section>
  );
}
