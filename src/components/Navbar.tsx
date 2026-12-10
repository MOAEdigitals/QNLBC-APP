import React, { useEffect, useRef, useState } from 'react';
import { UserAccount, AppTab } from '../types';
import { ChevronLeft, Search, X, NotebookPen, Settings } from 'lucide-react';
import { BellIcon } from './AnimatedIcons';
import { useHeaderSearchContext } from './HeaderSearch';
import { useBackLayer } from '../hooks/useBackLayer';

const TAB_LABELS: Record<AppTab, string> = {
  home: 'Setlists',
  recognitions: 'Celebrants',
  'special-numbers': 'Schedules',
  songs: 'Songs',
  outlines: 'Bible',
  settings: 'Profile',
};

interface NavbarProps {
  currentUser?: UserAccount | null;
  users?: UserAccount[];
  currentTab: AppTab;
  onNavigateToSettings?: () => void;
  onOpenNotifications?: () => void;
  onOpenNotepad?: () => void;
  onOpenSettings?: () => void;
  title?: string;
  /** A back chevron left of the title, for screens opened from another screen (Bible, Sermons, Settings). */
  onBack?: () => void;
  backLabel?: string;
  unreadNotifications?: number;
  online?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onOpenNotifications,
  onOpenNotepad,
  onOpenSettings,
  title,
  onBack,
  backLabel = 'Back',
  unreadNotifications = 0,
  online,
}) => {
  const lastUnread = useRef(unreadNotifications);
  const [bellPulse, setBellPulse] = useState(0);
  useEffect(() => {
    if (unreadNotifications > lastUnread.current) setBellPulse(pulse => pulse + 1);
    lastUnread.current = unreadNotifications;
  }, [unreadNotifications]);
  const { search } = useHeaderSearchContext();
  const [isSearchOpened, setIsSearching] = useState(false);
  // A filter must never remain active behind a collapsed search button.
  const isSearching = Boolean(search && (isSearchOpened || search.value.length > 0));
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusRequestedRef = useRef(false);
  const closeSearch = () => { inputRef.current?.blur(); search?.onChange(''); setIsSearching(false); };
  useBackLayer(isSearching, closeSearch);
  useEffect(() => { setIsSearching(false); }, [currentTab, search?.label]);
  useEffect(() => {
    if (!isSearching || !search?.onOpen) return;
    const scrollToResults = search.onOpen;
    scrollToResults();
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', scrollToResults);
    return () => viewport?.removeEventListener('resize', scrollToResults);
  }, [isSearching, search?.onOpen]);
  useEffect(() => {
    if (isSearchOpened && focusRequestedRef.current) inputRef.current?.focus();
    focusRequestedRef.current = false;
  }, [isSearchOpened]);
  useEffect(() => {
    if (!isSearching || search?.value.length) return;
    const dismiss = (event: PointerEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) setIsSearching(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [isSearching, search?.value]);
  return (
    <header data-app-header className="sticky top-0 z-30 bg-white dark:bg-slate-950 transition-colors">
      <div className="max-w-4xl mx-auto px-4 py-2 flex min-h-12 items-center justify-between gap-3">
        {isSearching && search ? (
          <div ref={searchRef} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input ref={inputRef} type="search" name="header_search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} data-form-type="other" data-lpignore="true" value={search.value} onChange={(event) => search.onChange(event.target.value)} onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              // Prevent native search inputs from silently clearing the active query.
              event.preventDefault();
              closeSearch();
            }} placeholder={search.placeholder} aria-label={search.label} className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 dark:text-white [&::-webkit-search-cancel-button]:hidden" />
            <button type="button" onPointerDown={(event) => event.preventDefault()} onClick={() => { setIsSearching(true); search.onChange(''); }} aria-label="Clear search" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
          </div>
        ) : <div className="flex items-center space-x-3">
          <div>
            <div className="flex items-center gap-1">
              {onBack && <button type="button" onClick={onBack} aria-label={backLabel} className="-ml-2 grid size-11 shrink-0 place-items-center rounded-lg text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><ChevronLeft aria-hidden="true" className="size-6" /></button>}
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white leading-tight">
                {title ?? TAB_LABELS[currentTab]}
              </h1>
            </div>
          </div>
        </div>}

        {!isSearching && <div className="flex items-center space-x-2">
          {search?.beforeSearch}
          {currentTab === 'outlines' && onOpenNotepad && <button type="button" onClick={onOpenNotepad} aria-label="Notepad" title="Notepad" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"><NotebookPen className="h-5 w-5" /></button>}
          {onOpenNotifications && <button type="button" onClick={onOpenNotifications} aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`} className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"><BellIcon className="h-5 w-5" trigger={bellPulse} />{unreadNotifications > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}</button>}
          {search && <button type="button" onClick={() => { focusRequestedRef.current = true; setIsSearching(true); }} aria-label="Search" title="Search" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Search className="h-5 w-5" /></button>}
          {onOpenSettings && <button type="button" onClick={onOpenSettings} aria-label="Settings" title="Settings" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Settings className="h-5 w-5" /></button>}
          {online !== undefined && <span role="img" aria-label={online ? 'Online' : 'Offline'} title={online ? 'Online' : 'Offline'} className={`size-2.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-400'}`} />}
        </div>}
      </div>
    </header>
  );
};

