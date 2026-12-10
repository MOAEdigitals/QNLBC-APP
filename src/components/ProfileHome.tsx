import React from 'react';
import type { UserAccount } from '../types';

interface ProfileHomeProps {
  currentUser: UserAccount;
  onOpenBible: () => void;
  onOpenSermons: () => void;
  onOpenNotepad: () => void;
}

/** Top of the Profile tab: who is signed in and the personal ministry tools. Settings rows follow below. */
export const ProfileHome: React.FC<ProfileHomeProps> = ({ currentUser, onOpenBible, onOpenSermons, onOpenNotepad }) => {
  const name = currentUser.displayName || currentUser.username;
  const avatar = currentUser.avatar || currentUser.avatarUrl;
  const role = currentUser.role === 'admin' ? 'Admin' : 'Member';
  const tools: Array<[string, () => void]> = [
    ['Bible', onOpenBible],
    ['Sermon outlines', onOpenSermons],
    ['Notepad', onOpenNotepad],
  ];
  return (
    <section aria-label="Profile" className="ui-revamp max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-3 px-1">
        <div className="size-14 shrink-0 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white grid place-items-center text-lg font-bold">
          {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <span>{name.substring(0, 1).toUpperCase()}</span>}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-slate-900 dark:text-white">{name}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{role}</p>
        </div>
      </div>
      <div>
        <h2 className="px-1 text-sm text-slate-500 dark:text-slate-400">My tools</h2>
        <nav aria-label="My tools" className="divide-y divide-slate-200 dark:divide-slate-800">
          {tools.map(([label, open]) => (
            <button key={label} type="button" className="ui-settings-row" onClick={open}>
              <span>{label}</span><span aria-hidden="true">›</span>
            </button>
          ))}
        </nav>
      </div>
      <h2 className="px-1 text-sm text-slate-500 dark:text-slate-400">Settings</h2>
    </section>
  );
};
