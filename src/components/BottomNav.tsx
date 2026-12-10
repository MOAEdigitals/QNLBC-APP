import React, { useLayoutEffect, useRef } from 'react';
import { AppTab } from '../types';
import { CalendarDays, Cake, ListMusic, Music, UserRound } from 'lucide-react';

interface BottomNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  /** Signed-in person's photo and name; the Profile tab shows the photo, or their initial. */
  avatarUrl?: string;
  name?: string;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  avatarUrl,
  name,
}) => {
  const navRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let previousHeight = 0;
    const measure = () => {
      const height = Math.ceil(nav.getBoundingClientRect().height);
      if (height <= 0 || height === previousHeight) return;
      previousHeight = height;
      document.documentElement.style.setProperty('--app-bottom-nav-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);
  // Order: Schedules opens first (it is the app's start tab), then the
  // worship team's Setlists and Songs, the presiders' Celebrants, and Profile.
  const tabs = [
    { id: 'special-numbers' as AppTab, label: 'Schedules', sublabel: 'Songs & Activities', icon: CalendarDays },
    { id: 'home' as AppTab, label: 'Setlists', sublabel: 'Order of Service', icon: ListMusic },
    { id: 'songs' as AppTab, label: 'Songs', sublabel: 'Library', icon: Music },
    { id: 'recognitions' as AppTab, label: 'Celebrants', sublabel: 'Birthdays & anniversaries', icon: Cake },
    // Profile holds Bible, sermon outlines, notepad and settings.
    { id: 'settings' as AppTab, label: 'Profile', sublabel: 'Bible, notes & settings', icon: UserRound },
  ];

  return (
    <nav
      ref={navRef}
      aria-label="Main navigation"
      className="app-bottom-nav fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-slate-950 pb-[var(--app-safe-bottom)] no-print"
    >
      <div className="max-w-4xl mx-auto flex items-center justify-around px-0 sm:px-2 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id || (tab.id === 'settings' && activeTab === 'outlines');

          return (
            <button
              key={tab.id}
              onClick={() => onChangeTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 min-w-0 h-14 flex flex-col items-center justify-center py-1 px-0 rounded-xl transition-colors relative ${
                isActive
                  ? 'text-slate-950 dark:text-white font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div>
                <div
                  className={`p-1.5 rounded-lg transition-transform ${
                    isActive ? 'scale-110 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' : ''
                  }`}
                >
                  {tab.id === 'settings' && (avatarUrl || name) ? (
                    <span data-profile-avatar className={`grid size-6 place-items-center overflow-hidden rounded-full bg-slate-200 text-[11px] font-bold text-slate-900 dark:bg-slate-700 dark:text-white ${isActive ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`}>
                      {avatarUrl ? <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : name!.substring(0, 1).toUpperCase()}
                    </span>
                  ) : <Icon className="w-5 h-5" />}
                </div>
              </div>
              <span className="app-nav-label w-full leading-tight mt-0.5 text-center whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
