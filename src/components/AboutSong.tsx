import React, { useState } from 'react';
import { ChevronRight, MessageSquareText } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

/**
 * What a song means, told to the congregation before singing it (Marius, Dec 26 2026).
 * `icon` sits in an open song's icon row; `row` is a labelled line above the fullscreen lyrics.
 */
export function AboutSong({ title, about, variant, onEdit }: {
  title: string;
  about?: string;
  variant: 'icon' | 'row';
  /** Given only when this account may edit songs. */
  onEdit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = about?.trim() ?? '';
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
          ? <div data-selectable-text className={`mt-2 whitespace-pre-wrap break-words font-medium select-text ${variant === 'row' ? 'text-[22px] leading-[1.5]' : 'text-[18px] leading-relaxed'}`}>{text}</div>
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
