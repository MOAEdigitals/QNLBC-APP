import { confirmAction } from '../../services/appDialogs';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Plus, Search, X, Trash2, RotateCcw, History, MoreVertical } from 'lucide-react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { loadNotes, openSupperNote, purgeNotes, saveNote, setNoteDeleted, type PersonalNote } from './data';
const button = 'min-h-11 min-w-11 rounded-xl px-3 flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50';
interface Editor { id: string; title: string; body: string; original?: PersonalNote }
export default function Notepad({ userId, onClose, offlineNotes, onContentChanged, supperRequest = 0 }: { supperRequest?: number; userId: string; onClose: () => void; offlineNotes?: PersonalNote[]; onContentChanged?: () => void }) {
  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const handledSupper = useRef(0);
  const [retry, setRetry] = useState(0);
  const offline = offlineNotes !== undefined;
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  const [loading, setLoading] = useState(!offlineNotes), [error, setError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false), [trash, setTrash] = useState(false);
  const [query, setQuery] = useState(''), [searchOpen, setSearchOpen] = useState(false);
  const lock = useRef(false), live = useRef(false), closeButton = useRef<HTMLButtonElement>(null);
  const readVersion = useRef(0);
  const searchInput = useRef<HTMLInputElement>(null);
  async function refresh() {
    if (offlineRef.current) return;
    const version = ++readVersion.current;
    const current = () => live.current && version === readVersion.current && !offlineRef.current;
    setLoading(true);
    try { const rows = await loadNotes(userId); if (current()) { setNotes(rows); setError(''); } }
    catch (e) { if (current()) setError((e as Error).message); }
    finally { if (current()) setLoading(false); }
  }
  useEffect(() => {
    live.current = true; closeButton.current?.focus();
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const focus = () => { if (!lock.current) void refresh(); };
    window.addEventListener('focus', focus);
    return () => { live.current = false; readVersion.current++; document.body.style.overflow = before; window.removeEventListener('focus', focus); };
  }, [userId]);
  useEffect(() => {
    readVersion.current++;
    if (offline) setError('');
    else void refresh();
  }, [offline, userId]);
  useEffect(() => {
    if (!supperRequest || supperRequest === handledSupper.current || busy) return;
    let cancelled = false;
    async function openPassage() {
      const dirty = editor && (editor.title !== (editor.original?.title || '') || editor.body !== (editor.original?.body || ''));
      if (dirty && !(await confirmAction('Discard unsaved changes and open the Lord’s Supper note?'))) {
        if (!cancelled) handledSupper.current = supperRequest;
        return;
      }
      try {
        const saved = offline ? offlineNotes?.find(note => !note.deleted_at && (note.supper_note || /^(?:the)?lords?supper$/.test(note.title.toLowerCase().replace(/[^a-z]/g, '')))) : await openSupperNote(userId);
        if (cancelled) return;
        if (!saved) throw new Error('Connect to open and save the Lord’s Supper passage.');
        handledSupper.current = supperRequest;
        update(saved); setTrash(false); setMenuOpen(false); setError('');
        setEditor({ id: saved.id, title: saved.title, body: saved.body, original: saved });
        if (!offline) onContentChanged?.();
      } catch (e) { if (!cancelled) setError((e as Error).message); }
    }
    void openPassage();
    return () => { cancelled = true; };
  }, [supperRequest, retry, offline, userId, busy]);
  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }
  async function closeEditor() {
    if (lock.current || !editor) return;
    const dirty = editor.title !== (editor.original?.title || '') || editor.body !== (editor.original?.body || '');
    if (dirty && !(await confirmAction('Discard unsaved note changes?'))) return;
    setMenuOpen(false); setEditor(null); setError('');
  }
  function closeSearch() { searchInput.current?.blur(); setQuery(''); setSearchOpen(false); }
  useBackLayer(true, () => { if (!lock.current) onClose(); });
  function closeTrash() {
    if (lock.current) return;
    closeSearch();
    setTrash(false);
    setError('');
  }
  useBackLayer(trash, closeTrash);
  useBackLayer(!!editor, closeEditor);
  useBackLayer(!editor && (searchOpen || !!query), closeSearch);
  useBackLayer(menuOpen, closeMenu);
  const update = (note: PersonalNote) => setNotes(rows => [note, ...rows.filter(row => row.id !== note.id)].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  async function save() {
    if (!editor || lock.current || offlineRef.current) return;
    lock.current = true; setBusy(true); setError('');
    try { const note = await saveNote(userId, editor.id, editor.title, editor.body, editor.original); onContentChanged?.(); if (live.current) { update(note); setEditor(null); } }
    catch (e) { if (live.current) setError((e as Error).message); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }
  async function removeOrRestore(note: PersonalNote, deleted: boolean) {
    if (lock.current || offlineRef.current || (deleted && !(await confirmAction('Move this note to Recently deleted?')))) return;
    if (lock.current || offlineRef.current) return;
    lock.current = true; setBusy(true); setError('');
    try { const saved = await setNoteDeleted(note, deleted); onContentChanged?.(); if (live.current) { update(saved); setEditor(null); } }
    catch (e) { if (live.current) setError((e as Error).message); }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }
  async function permanentlyDelete(note?: PersonalNote) {
    if (lock.current || offlineRef.current) return;
    const message = note ? 'Permanently delete this note?' : 'Permanently delete all notes in Trash?';
    if (!(await confirmAction(message)) || lock.current || offlineRef.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const remaining = await purgeNotes(userId, note);
      onContentChanged?.();
      if (live.current) setNotes(remaining);
    } catch (e) {
      if (live.current) setError((e as Error).message);
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  const source = offlineNotes ?? notes;
  const dirty = editor && (editor.title !== (editor.original?.title || '') || editor.body !== (editor.original?.body || ''));
  const visible = source.filter(note => !!note.deleted_at === trash && `${note.title}\n${note.body}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section role="dialog" aria-modal="true" aria-label="Notepad" data-note-editor={editor ? true : undefined} data-no-swipe className="ui-viewport-screen fixed inset-0 z-[180] flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (menuOpen) closeMenu(); else if (editor) closeEditor(); else if (searchOpen || query) closeSearch(); else if (trash) closeTrash(); else if (!lock.current) onClose(); }
    if (e.key === 'Tab') {
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, summary')).filter(x => x.offsetParent !== null);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  }}>
    <header className={'shrink-0 pt-[var(--app-safe-top)] ' + (editor ? '' : 'border-b border-slate-200 dark:border-slate-800')}><div className="max-w-4xl mx-auto flex items-center gap-2 px-3 py-2">
      {/* Search replaces the header row, like the app's top bar search. */}
      {!editor && (searchOpen || !!query) ? <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input ref={searchInput} type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label="Find notes" value={query} onChange={e => setQuery(e.target.value)} placeholder={trash ? 'Search deleted notes' : 'Search notes'} className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 dark:text-white [&::-webkit-search-cancel-button]:hidden" />
        <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => { if (query) { setQuery(''); searchInput.current?.focus(); } else closeSearch(); }} aria-label={query ? 'Clear search' : 'Close note search'} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
      </div> : <>
      <button ref={closeButton} className={button} aria-label={editor || trash ? 'Back to notes' : 'Close notepad'} disabled={busy} onClick={() => editor ? closeEditor() : trash ? closeTrash() : onClose()}><ArrowLeft className="w-5 h-5" /></button>
      <h2 className={editor ? "sr-only" : "text-lg font-semibold flex-1"}>{editor ? offlineNotes ? 'Note' : 'Edit note' : trash ? 'Recently deleted' : 'Notepad'}</h2>
      {editor && <span className="flex-1" />}{editor ? !offlineNotes && <><button className={button} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></> : <>
        <button className={button} aria-label="Search notes" onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchInput.current?.focus()); }}><Search className="w-5 h-5" /></button>
        {!offlineNotes && (trash ? notes.some(note => note.deleted_at) && <details className="relative"><summary aria-label="Recently deleted options" className={button + ' cursor-pointer list-none'}><MoreVertical className="size-5" /></summary><div className="absolute right-0 z-10 w-max rounded-lg bg-white p-1 shadow-lg dark:bg-slate-800"><button className={button + ' text-rose-600 dark:text-rose-400'} disabled={busy} onClick={() => void permanentlyDelete()}>Delete all</button></div></details> : <button className={button} aria-label="Recently deleted" onClick={() => { closeSearch(); setTrash(true); }}><History className="w-5 h-5" /></button>)}
      </>}
      </>}
    </div></header>
    {error && <p role="alert" className="max-w-4xl mx-auto w-full p-3 text-sm text-rose-600">{error}{supperRequest > handledSupper.current ? <button className="ml-3 underline" onClick={() => setRetry(v => v + 1)}>Retry</button> : !editor && <button className="ml-3 underline" onClick={() => void refresh()}>Retry</button>}</p>}
    {offline && <p role="status" className="max-w-4xl mx-auto w-full px-4 py-2 text-sm text-slate-600 dark:text-slate-300">
      {dirty ? 'Offline. Your draft is still open. Reconnect to save it.' : 'Offline. Your notes are read-only.'}
    </p>}
    {editor ? <div className="max-w-4xl mx-auto w-full flex-1 min-h-0 flex flex-col px-4 pb-[var(--app-safe-bottom)]">
      <input aria-label="Note title" maxLength={200} disabled={busy} readOnly={!!offlineNotes} value={editor.title} onChange={e => setEditor(previous => previous ? { ...previous, title: e.target.value } : previous)} placeholder="Title" className="w-full shrink-0 bg-transparent text-xl font-semibold py-4 outline-none" />
      <textarea aria-label="Note text" maxLength={200000} disabled={busy} readOnly={offline} value={editor.body} onChange={e => setEditor(previous => previous ? { ...previous, body: e.target.value } : previous)} placeholder="Note" className="flex-1 min-h-0 w-full resize-none bg-transparent text-lg leading-relaxed outline-none pb-6" />
      {editor.original && !offline && <div className="relative ml-auto pb-2">
        {menuOpen && <><button aria-label="Close note options" className="fixed inset-0 z-10 cursor-default" onClick={closeMenu} />
          <div className="absolute bottom-full right-0 z-20 w-44 rounded-xl bg-white p-1 shadow-lg dark:bg-stone-800">
            <button className={button + ' w-full'} disabled={busy} onClick={() => { closeMenu(); void removeOrRestore(editor.original!, true); }}><Trash2 className="size-4" />Delete note</button>
          </div></>}
        <button ref={menuButton} aria-label="Note options" aria-expanded={menuOpen} className={button} disabled={busy} onClick={() => setMenuOpen(value => !value)}><MoreVertical className="size-5" /></button>
      </div>}
    </div> : <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28"><div className="max-w-4xl mx-auto">
      {trash && source.some(note => note.deleted_at) && <p className="pt-3 text-sm text-slate-500 dark:text-slate-400">Notes are permanently deleted after 30 days.</p>}
      {!offline && loading && <p role="status" className="py-4 text-sm text-slate-500">Loading notes…</p>}
      {(offline || !loading) && !visible.length && <p className="py-12 text-center text-slate-500">{query ? 'No matching notes.' : trash ? 'No deleted notes.' : 'No notes yet.'}</p>}
      <div className="grid gap-3 sm:grid-cols-2 py-3">{visible.map(note => <article key={note.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
        {trash ? <><h3 className="font-semibold break-words">{note.title}</h3><p className="whitespace-pre-wrap line-clamp-3 text-sm mt-2">{note.body}</p>{!offline && <div className="mt-2 flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => void removeOrRestore(note, false)}><RotateCcw className="w-4 h-4" />Restore</button><details className="relative"><summary aria-label="Deleted note options" className={button + ' cursor-pointer list-none'}><MoreVertical className="size-5" /></summary><div className="absolute right-0 z-10 w-max rounded-lg bg-white p-1 shadow-lg dark:bg-slate-800"><button className={button + ' text-rose-600 dark:text-rose-400'} disabled={busy} onClick={() => void permanentlyDelete(note)}><Trash2 className="w-4 h-4" />Delete</button></div></details></div>}</> : <button className="w-full text-left" onClick={() => { setError(''); setEditor({ id: note.id, title: note.title, body: note.body, original: note }); }}><h3 className="font-semibold break-words">{note.title}</h3><p className="whitespace-pre-wrap line-clamp-4 text-sm mt-2 text-slate-500 dark:text-slate-400 break-words">{note.body}</p></button>}
      </article>)}</div>
    </div></div>}
    {!offlineNotes && !editor && !trash && <button aria-label="Add note" onClick={() => { setError(''); setEditor({ id: crypto.randomUUID(), title: '', body: '' }); }} className="absolute right-4 bottom-[calc(1.5rem+var(--app-safe-bottom))] w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg"><Plus className="w-6 h-6" /></button>}
  </section>;
}
