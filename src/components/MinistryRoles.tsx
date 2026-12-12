import React, { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import { confirmAction } from '../services/appDialogs';
import { deleteMinistryRole, saveMinistryRole, type MinistryRole } from '../services/ministryRoles';

/** Role tags on an account (labels only). */
export function RoleTags({ roles, roleIds }: { roles: MinistryRole[]; roleIds?: string[] }) {
  const picked = roles.filter(role => roleIds?.includes(role.id));
  if (!picked.length) return null;
  return <span className="mt-1 flex flex-wrap gap-1">{picked.map(role => <span key={role.id} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">{role.name}</span>)}</span>;
}

/** Pick several roles for one person. */
export function RolePicker({ roles, value, onChange, disabled }: { roles: MinistryRole[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  return <fieldset className="block text-sm font-medium"><legend>Ministry roles</legend>
    <p className="text-xs font-normal text-slate-500">Labels only. Access is set below, per person.</p>
    <div className="mt-2 flex flex-wrap gap-2">{roles.map(role => {
      const on = value.includes(role.id);
      return <button key={role.id} type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={() => onChange(on ? value.filter(id => id !== role.id) : [...value, role.id])}
        className={`min-h-10 rounded-xl border px-3 text-sm ${on ? 'border-[var(--ui-primary)] bg-[var(--ui-primary)] text-white' : 'border-slate-300 dark:border-slate-700'}`}>{role.name}</button>;
    })}
    {!roles.length && <span className="text-sm font-normal text-slate-500">No roles yet. Add them in the Roles tab.</span>}</div>
  </fieldset>;
}

/** Settings → People & Accounts → Roles: the admin's list of ministry roles. */
export function MinistryRolesManagement({ roles, counts, onRefresh, loadError }: { roles: MinistryRole[]; counts: Record<string, number>; onRefresh: () => Promise<void>; loadError?: string }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const cancel = () => { if (!lock.current) { setEditing(null); setAdding(false); setName(''); setError(''); } };
  useBackLayer(adding || !!editing, cancel);
  const run = async (work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await work(); setEditing(null); setAdding(false); setName(''); await onRefresh(); }
    catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  const remove = async (role: MinistryRole) => {
    const used = counts[role.id] || 0;
    if (!(await confirmAction(used ? `Remove the ${role.name} role from ${used} ${used === 1 ? 'person' : 'people'} and delete it?` : `Delete the ${role.name} role?`))) return;
    await run(() => deleteMinistryRole(role.id));
  };
  const editor = <form className="space-y-3 py-3" onSubmit={event => { event.preventDefault(); void run(() => saveMinistryRole(editing, name, roles.length + 1)); }}>
    <label className="block text-sm font-medium">{editing ? 'Rename role' : 'New role'}<input autoFocus required disabled={busy} maxLength={40} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Usher" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-transparent px-3 dark:border-slate-700" /></label>
    <div className="flex justify-end gap-2"><button type="button" disabled={busy} className="ui-secondary" onClick={cancel}>Cancel</button><button type="submit" disabled={busy || !name.trim()} className="ui-primary">{busy ? 'Saving…' : editing ? 'Save' : 'Add role'}</button></div>
  </form>;
  return <section className="settings-content-card space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-slate-600 dark:text-slate-300">Roles are labels for names and filters. They don’t give access.</span><button type="button" className="ui-primary" disabled={busy || adding || !!editing} onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add role</button></div>
    {adding && editor}
    {(error || loadError) && <p role="alert" className="text-sm text-rose-600">{error || loadError}</p>}
    <div className="divide-y divide-slate-200 dark:divide-slate-800">{roles.map(role => <div key={role.id}>
      <div className="flex min-h-14 items-center gap-2"><div className="min-w-0 flex-1"><p className="font-semibold">{role.name}</p><p className="text-xs text-slate-500">{counts[role.id] || 0} {(counts[role.id] || 0) === 1 ? 'person' : 'people'}</p></div>
        <button type="button" disabled={busy || adding} className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Rename ${role.name}`} onClick={() => { setEditing(role.id); setName(role.name); setError(''); }}><Pencil className="h-4 w-4" /></button>
        <button type="button" disabled={busy || adding} className="grid h-11 w-11 place-items-center rounded-xl text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Delete ${role.name}`} onClick={() => void remove(role)}><Trash2 className="h-4 w-4" /></button></div>
      {editing === role.id && editor}
    </div>)}</div>
    {!roles.length && !loadError && <p className="py-6 text-center text-sm text-slate-500">No roles yet.</p>}
  </section>;
}
