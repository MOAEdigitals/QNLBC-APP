import React, { useMemo, useState } from 'react';
import { ChevronRight, MessageSquareText } from 'lucide-react';
import { loadBible } from '../features/bible/data';
import { bibleVersions } from '../features/bible/model';
import { englishSongVerse, preparedEnglishVerse, splitSongAbout, type SongVerse } from '../utils/songAbout';
import { BottomSheet } from './BottomSheet';

const kjv = bibleVersions.find(version => version.id === 'kjv')!;

/** The verse, Tagalog first, with a switch to the KJV (Marius, Dec 26 2026: only the verse has English). */
function AboutVerse({ verse, prepared }: { verse: SongVerse; prepared: ReturnType<typeof preparedEnglishVerse> }) {
  const [language, setLanguage] = useState<'tl' | 'en'>('tl');
  const [english, setEnglish] = useState<ReturnType<typeof englishSongVerse> | 'loading' | 'failed'>(null);
  const choose = (next: 'tl' | 'en') => {
    setLanguage(next);
    if (next === 'tl' || prepared || english === 'loading' || (english && english !== 'failed')) return;
    setEnglish('loading');
    loadBible(kjv).then(bible => setEnglish(englishSongVerse(bible, verse) ?? 'failed'), () => setEnglish('failed'));
  };
  const shown = language === 'tl' ? verse : prepared ?? (typeof english === 'object' ? english : null);
  return (
    <div className="my-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-bold">{shown?.reference ?? verse.reference}{language === 'en' && shown ? ' (KJV)' : ''}</p>
        <div role="radiogroup" aria-label="Verse language" className="inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-100 p-0.5 text-sm dark:border-slate-800 dark:bg-slate-900">
          {([['tl', 'Tagalog'], ['en', 'English']] as const).map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={language === value} onClick={() => choose(value)}
              className={`min-h-11 rounded-full px-3 font-semibold cursor-pointer ${language === value ? 'bg-[var(--ui-primary)] text-white' : 'text-slate-600 dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
      </div>
      <p lang={language} aria-live="polite" className="mt-2">
        {shown?.text ?? <span className="text-sm text-slate-500 dark:text-slate-400">{english === 'failed' ? 'The English verse could not be loaded. Connect to the internet, then tap English again.' : 'Loading…'}</span>}
      </p>
    </div>
  );
}

/**
 * What a song means, told to the congregation before singing it (Marius, Dec 26 2026).
 * `icon` sits in an open song's icon row; `row` is a labelled line above the fullscreen lyrics.
 */
export function AboutSong({ title, about, verseEnglish, variant, onEdit }: {
  title: string;
  about?: string;
  verseEnglish?: { reference: string; text: string };
  variant: 'icon' | 'row';
  /** Given only when this account may edit songs. */
  onEdit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = about?.trim() ?? '';
  const { before, verse, after } = useMemo(() => splitSongAbout(text), [text]);
  if (variant === 'row' && !text) return null;

  return (
    // The sheet is a portal: keep its touches away from the fullscreen view's swipe-to-exit.
    <div className={variant === 'icon' ? 'contents' : undefined} onTouchStart={event => event.stopPropagation()}>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="About this song"
          aria-label="About this song"
          className={`p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-500 transition-colors shadow-2xs cursor-pointer flex items-center justify-center ${
            text ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          <MessageSquareText className="w-4 h-4" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-sm font-semibold text-slate-900 cursor-pointer dark:border-slate-700 dark:bg-slate-800/60 dark:text-white"
        >
          <MessageSquareText className="size-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span className="flex-1">About this song</span>
          <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
      )}
      <BottomSheet open={open} title={title} onClose={() => setOpen(false)} swipeAnywhere>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">About this song</p>
        {text
          ? <div data-selectable-text className={`mt-2 whitespace-pre-wrap break-words font-medium select-text ${variant === 'row' ? 'text-[22px] leading-[1.5]' : 'text-[18px] leading-relaxed'}`}>
              {before}
              {verse && <AboutVerse key={`${verse.reference} ${verse.text}`} verse={verse} prepared={preparedEnglishVerse(verse, verseEnglish)} />}
              {after}
            </div>
          : <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Nothing written yet. Add what this song means, to share before singing it.</p>}
        {onEdit && (
          <button type="button" className="ui-secondary mt-4 min-h-11 w-full" onClick={() => { setOpen(false); onEdit(); }}>
            {text ? 'Edit' : 'Add'}
          </button>
        )}
      </BottomSheet>
    </div>
  );
}
