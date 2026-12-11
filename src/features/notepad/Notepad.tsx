import { confirmAction } from '../../services/appDialogs';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Search, X, Trash2, RotateCcw, History, MoreVertical, Pin, Palette, ListChecks, Square, CheckSquare, Plus, LayoutGrid, Rows3, Check, ChevronDown } from 'lucide-react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { loadNotes, openSupperNote, purgeNotes, saveNote, setNoteDeleted, type NoteFields, type PersonalNote } from './data';

const button = 'min-h-11 min-w-11 rounded-xl px-3 flex items-center justify-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50';

/** Sticky-note colours. Class strings are written out in full so Tailwind keeps them. */
export const NOTE_COLORS = [
  { id: 'default', name: 'Default', card: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700', screen: 'bg-white dark:bg-slate-950' },
  { id: 'red', name: 'Red', card: 'bg-[#faafa8] dark:bg-[#77172e] border-transparent', screen: 'bg-[#faafa8] dark:bg-[#77172e]' },
  { id: 'orange', name: 'Orange', card: 'bg-[#f39f76] dark:bg-[#692b17] border-transparent', screen: 'bg-[#f39f76] dark:bg-[#692b17]' },
  { id: 'yellow', name: 'Yellow', card: 'bg-[#fff8b8] dark:bg-[#7c4a03] border-transparent', screen: 'bg-[#fff8b8] dark:bg-[#7c4a03]' },
  { id: 'green', name: 'Green', card: 'bg-[#e2f6d3] dark:bg-[#264d3b] border-transparent', screen: 'bg-[#e2f6d3] dark:bg-[#264d3b]' },
  { id: 'teal', name: 'Teal', card: 'bg-[#b4ddd3] dark:bg-[#0c625d] border-transparent', screen: 'bg-[#b4ddd3] dark:bg-[#0c625d]' },
  { id: 'blue', name: 'Blue', card: 'bg-[#d4e4ed] dark:bg-[#256377] border-transparent', screen: 'bg-[#d4e4ed] dark:bg-[#256377]' },
  { id: 'darkblue', name: 'Dark blue', card: 'bg-[#aeccdc] dark:bg-[#284255] border-transparent', screen: 'bg-[#aeccdc] dark:bg-[#284255]' },
  { id: 'purple', name: 'Purple', card: 'bg-[#d3bfdb] dark:bg-[#472e5b] border-transparent', screen: 'bg-[#d3bfdb] dark:bg-[#472e5b]' },
  { id: 'pink', name: 'Pink', card: 'bg-[#f6e2dd] dark:bg-[#6c394f] border-transparent', screen: 'bg-[#f6e2dd] dark:bg-[#6c394f]' },
  { id: 'brown', name: 'Brown', card: 'bg-[#e9e3d4] dark:bg-[#4b443a] border-transparent', screen: 'bg-[#e9e3d4] dark:bg-[#4b443a]' },
  { id: 'gray', name: 'Gray', card: 'bg-[#efeff1] dark:bg-[#232427] border-transparent', screen: 'bg-[#efeff1] dark:bg-[#232427]' },
] as const;
const colorOf = (id?: string | null) => NOTE_COLORS.find(color => color.id === id) ?? NOTE_COLORS[0];

/** Checklist notes keep one item per line: "[ ] text" or "[x] text". */
export interface ChecklistItem { checked: boolean; text: string }
export function parseChecklist(body: string): ChecklistItem[] {
  if (!body) return [];
  return body.split(/\r?\n/).map(line => {
    const mark = /^\[( |x|X)\] ?/.exec(line);
    return mark ? { checked: mark[1] !== ' ', text: line.slice(mark[0].length) } : { checked: false, text: line };
  });
}
export const serializeChecklist = (items: ChecklistItem[]) => items.map(item => `[${item.checked ? 'x' : ' '}] ${item.text}`).join('\n');
export const toChecklist = (body: string) => serializeChecklist(body.split(/\r?\n/).filter(line => line.trim()).map(text => ({ checked: false, text })));
export const fromChecklist = (body: string) => parseChecklist(body).map(item => item.text).join('\n');

const fieldsOf = (note: PersonalNote): NoteFields => ({ title: note.title, body: note.body, color: note.color || 'default', pinned: !!note.pinned, checklist: !!note.checklist });
const snapshot = (editor: Editor): NoteFields => ({ title: editor.title, body: editor.body, color: editor.color, pinned: editor.pinned, checklist: editor.checklist });
const sameFields = (a: NoteFields, b: NoteFields) => a.title === b.title && a.body === b.body && a.color === b.color && a.pinned === b.pinned && a.checklist === b.checklist;
const isDirty = (editor: Editor) => !sameFields(snapshot(editor), editor.base);
const isBlank = (fields: NoteFields) => !fields.title.trim() && (fields.checklist ? parseChecklist(fields.body).every(item => !item.text.trim()) : !fields.body.trim());
function editedLabel(iso?: string) {
  if (!iso) return '';
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const today = new Date().toDateString() === when.toDateString();
  return 'Edited ' + (today ? when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : when.toLocaleDateString([], { month: 'short', day: 'numeric' }));
}
const LAYOUT_KEY = 'qnlbc:notepad-layout';
function readLayout(): 'grid' | 'list' { try { return window.localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } }

interface Editor extends NoteFields { id: string; original?: PersonalNote; base: NoteFields }

function NoteCard({ note, onOpen }: { note: PersonalNote; onOpen?: () => void }) {
  const items = note.checklist ? parseChecklist(note.body) : [];
  const open = items.filter(item => !item.checked && item.text.trim()), done = items.filter(item => item.checked && item.text.trim()).length;
  const content = <>
    {note.title.trim() && <h3 className="font-semibold break-words">{note.title}</h3>}
    {note.checklist ? <ul className={'space-y-1 text-sm ' + (note.title.trim() ? 'mt-2' : '')}>
      {open.slice(0, 8).map((item, index) => <li key={index} className="flex items-start gap-2 break-words"><Square className="mt-0.5 size-4 shrink-0 opacity-60" /><span className="min-w-0">{item.text}</span></li>)}
      {open.length > 8 && <li className="text-xs opacity-70">…</li>}
      {done > 0 && <li className="pt-1 text-xs opacity-70">+ {done} checked item{done === 1 ? '' : 's'}</li>}
    </ul> : note.body.trim() && <p className={'whitespace-pre-wrap line-clamp-[10] text-sm break-words opacity-80 ' + (note.title.trim() ? 'mt-2' : '')}>{note.body}</p>}
  </>;
  return onOpen ? <button className="w-full p-4 text-left" onClick={onOpen}>{content}</button> : <div className="p-4">{content}</div>;
}

function ChecklistEditor({ body, readOnly, onChange }: { body: string; readOnly: boolean; onChange: (body: string) => void }) {
  const items = parseChecklist(body);
  const [showChecked, setShowChecked] = useState(true);
  const focusIndex = useRef<number | null>(null);
  const inputs = useRef(new Map<number, HTMLInputElement>());
  useEffect(() => {
    if (focusIndex.current === null) return;
    const input = inputs.current.get(focusIndex.current);
    focusIndex.current = null;
    if (input) { input.focus(); const end = input.value.length; input.setSelectionRange?.(end, end); }
  });
  const write = (next: ChecklistItem[]) => onChange(serializeChecklist(next));
  const change = (index: number, patch: Partial<ChecklistItem>) => write(items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const add = (after?: number) => {
    const at = after === undefined ? items.length : after + 1;
    focusIndex.current = at;
    write([...items.slice(0, at), { checked: false, text: '' }, ...items.slice(at)]);
  };
  const remove = (index: number) => {
    const before = items.slice(0, index).map((item, i) => ({ item, i })).filter(({ item }) => !item.checked).at(-1);
    focusIndex.current = before ? before.i : null;
    write(items.filter((_, i) => i !== index));
  };
  const row = (item: ChecklistItem, index: number) => <li key={index} className="flex items-center gap-1">
    <button type="button" disabled={readOnly} aria-label={item.checked ? 'Uncheck item' : 'Check item'} aria-pressed={item.checked} className="flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10" onClick={() => change(index, { checked: !item.checked })}>
      {item.checked ? <CheckSquare className="size-5 opacity-70" /> : <Square className="size-5 opacity-70" />}
    </button>
    <input ref={element => { if (element) inputs.current.set(index, element); else inputs.current.delete(index); }} aria-label="List item" readOnly={readOnly} value={item.text} maxLength={2000}
      onChange={e => change(index, { text: e.target.value })}
      onKeyDown={e => {
        if (readOnly) return;
        if (e.key === 'Enter') { e.preventDefault(); add(index); }
        else if (e.key === 'Backspace' && !item.text) { e.preventDefault(); remove(index); }
      }}
      className={'min-h-10 min-w-0 flex-1 bg-transparent text-lg outline-none ' + (item.checked ? 'line-through opacity-60' : '')} />
    {!readOnly && <button type="button" aria-label="Remove item" className="flex size-10 shrink-0 items-center justify-center rounded-lg opacity-60 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => remove(index)}><X className="size-4" /></button>}
  </li>;
  const indexed = items.map((item, index) => ({ item, index }));
  const unchecked = indexed.filter(({ item }) => !item.checked), checked = indexed.filter(({ item }) => item.checked);
  return <div className="pb-6">
    <ul>{unchecked.map(({ item, index }) => row(item, index))}</ul>
    {!readOnly && <button type="button" className="flex min-h-10 items-center gap-2 pl-2 text-base opacity-70" onClick={() => add()}><Plus className="size-5" />List item</button>}
    {checked.length > 0 && <div className="mt-3 border-t border-black/10 pt-2 dark:border-white/10">
      <button type="button" aria-expanded={showChecked} className="flex min-h-10 items-center gap-2 pl-2 text-sm opacity-70" onClick={() => setShowChecked(value => !value)}>
        <ChevronDown className={'size-4 transition-transform ' + (showChecked ? '' : '-rotate-90')} />{checked.length} checked item{checked.length === 1 ? '' : 's'}
      </button>
      {showChecked && <ul>{checked.map(({ item, index }) => row(item, index))}</ul>}
    </div>}
  </div>;
}

export default function Notepad({ userId, onClose, offlineNotes, onContentChanged, supperRequest = 0 }: { supperRequest?: number; userId: string; onClose: () => void; offlineNotes?: PersonalNote[]; onContentChanged?: () => void }) {
  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [menuOpen, setMenuOpen] = useState(false), [paletteOpen, setPaletteOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const handledSupper = useRef(0);
  const [retry, setRetry] = useState(0);
  const offline = offlineNotes !== undefined;
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  const [loading, setLoading] = useState(!offlineNotes), [error, setError] = useState('');
  const [editor, setEditorState] = useState<Editor | null>(null);
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  const setEditor = (next: Editor | null | ((previous: Editor | null) => Editor | null)) => setEditorState(previous => {
    const value = typeof next === 'function' ? next(previous) : next;
    editorRef.current = value;
    return value;
  });
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [busy, setBusy] = useState(false), [trash, setTrash] = useState(false);
  const [query, setQuery] = useState(''), [searchOpen, setSearchOpen] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list'>(readLayout);
  const lock = useRef(false), live = useRef(false), closeButton = useRef<HTMLButtonElement>(null);
  const saving = useRef<Promise<boolean> | null>(null), closing = useRef(false);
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
    const focus = () => { if (!lock.current && !editorRef.current) void refresh(); };
    const hidden = () => { if (document.visibilityState === 'hidden') void flush(); };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', hidden);
    return () => { live.current = false; readVersion.current++; document.body.style.overflow = before; window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', hidden); };
  }, [userId]);
  useEffect(() => {
    readVersion.current++;
    if (offline) setError('');
    else void refresh();
  }, [offline, userId]);
  const update = (note: PersonalNote) => setNotes(rows => [note, ...rows.filter(row => row.id !== note.id)].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  function openEditor(note?: PersonalNote, checklist = false) {
    const fields: NoteFields = note ? fieldsOf(note) : { title: '', body: checklist ? '[ ] ' : '', color: 'default', pinned: false, checklist };
    setError(''); setSaveState('idle'); setMenuOpen(false); setPaletteOpen(false);
    setEditor({ id: note?.id ?? crypto.randomUUID(), ...fields, original: note, base: { ...fields } });
  }
  /** Saves the open note if it changed. Resolves true when nothing is left unsaved. */
  async function flush(): Promise<boolean> {
    while (saving.current) await saving.current;
    const current = editorRef.current;
    if (!current || !isDirty(current)) return true;
    const fields = snapshot(current);
    if (isBlank(fields)) return !current.original;
    if (offlineRef.current) return false;
    const run = (async () => {
      setSaveState('saving');
      try {
        const note = await saveNote(userId, current.id, fields, current.original);
        onContentChanged?.();
        if (live.current) {
          update(note);
          setEditor(previous => previous && previous.id === current.id ? { ...previous, original: note, base: fields } : previous);
          setSaveState('idle'); setError('');
        }
        return true;
      } catch (e) {
        if (live.current) { setError((e as Error).message); setSaveState('error'); }
        return false;
      }
    })();
    saving.current = run;
    try { return await run; } finally { if (saving.current === run) saving.current = null; }
  }
  // Keep-style autosave: a short pause after typing saves the note.
  useEffect(() => {
    if (!editor || offline || !isDirty(editor) || isBlank(snapshot(editor)) || saveState === 'error') return;
    const timer = window.setTimeout(() => { void flush(); }, 1000);
    return () => window.clearTimeout(timer);
  }, [editor, offline, saveState]);
  useEffect(() => {
    if (!supperRequest || supperRequest === handledSupper.current || busy) return;
    let cancelled = false;
    async function openPassage() {
      if (!(await flush()) && !(await confirmAction('Discard unsaved changes and open the Lord’s Supper note?'))) {
        if (!cancelled) handledSupper.current = supperRequest;
        return;
      }
      try {
        const saved = offline ? offlineNotes?.find(note => !note.deleted_at && (note.supper_note || /^(?:the)?lords?supper$/.test(note.title.toLowerCase().replace(/[^a-z]/g, '')))) : await openSupperNote(userId);
        if (cancelled) return;
        if (!saved) throw new Error('Connect to open and save the Lord’s Supper passage.');
        handledSupper.current = supperRequest;
        update(saved); setTrash(false);
        openEditor(saved);
        if (!offline) onContentChanged?.();
      } catch (e) { if (!cancelled) setError((e as Error).message); }
    }
    void openPassage();
    return () => { cancelled = true; };
  }, [supperRequest, retry, offline, userId, busy]);
  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }
  async function closeEditor() {
    if (lock.current || closing.current || !editorRef.current) return;
    closing.current = true;
    try {
      const saved = await flush();
      const current = editorRef.current;
      if (!current) return;
      if (current.original && isDirty(current) && isBlank(snapshot(current)) && !offlineRef.current) {
        // Emptying a note and leaving it moves it to Recently deleted, like Keep.
        await removeOrRestore(current.original, true, false);
        return;
      }
      if (!saved && isDirty(current) && !(await confirmAction(offlineRef.current ? 'You are offline. Discard unsaved note changes?' : 'This note could not be saved. Discard your changes?'))) return;
      setMenuOpen(false); setPaletteOpen(false); setEditor(null); setError(''); setSaveState('idle');
    } finally { closing.current = false; }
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
  useBackLayer(paletteOpen, () => setPaletteOpen(false));
  async function removeOrRestore(note: PersonalNote, deleted: boolean, ask = true) {
    if (lock.current || offlineRef.current || (deleted && ask && !(await confirmAction('Move this note to Recently deleted?')))) return;
    if (lock.current || offlineRef.current) return;
    lock.current = true; setBusy(true); setError('');
    try { const saved = await setNoteDeleted(note, deleted); onContentChanged?.(); if (live.current) { update(saved); setEditor(null); setMenuOpen(false); setPaletteOpen(false); setSaveState('idle'); } }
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
  function toggleLayout() {
    const next = layout === 'grid' ? 'list' : 'grid';
    setLayout(next);
    try { window.localStorage.setItem(LAYOUT_KEY, next); } catch { /* layout stays for this visit */ }
  }
  const edit = (patch: Partial<NoteFields>) => { setSaveState(state => state === 'error' ? 'idle' : state); setEditor(previous => previous ? { ...previous, ...patch } : previous); };
  function toggleChecklist() {
    const current = editorRef.current;
    if (!current) return;
    edit(current.checklist ? { checklist: false, body: fromChecklist(current.body) } : { checklist: true, body: toChecklist(current.body) || '[ ] ' });
    setMenuOpen(false);
  }
  const source = offlineNotes ?? notes;
  const dirty = !!editor && isDirty(editor);
  const visible = source.filter(note => !!note.deleted_at === trash && `${note.title}\n${note.body}`.toLowerCase().includes(query.trim().toLowerCase()));
  const pinned = trash ? [] : visible.filter(note => note.pinned), others = trash ? visible : visible.filter(note => !note.pinned);
  const gridClass = layout === 'grid' ? 'columns-2 gap-3 sm:columns-3' : 'mx-auto max-w-xl';
  const renderCards = (rows: PersonalNote[]) => <div className={gridClass}>{rows.map(note => <article key={note.id} className={'mb-3 break-inside-avoid overflow-hidden rounded-xl border ' + colorOf(note.color).card}>
    {trash ? <><NoteCard note={note} />{!offline && <div className="flex flex-wrap gap-1 px-2 pb-2"><button className={button} disabled={busy} onClick={() => void removeOrRestore(note, false)}><RotateCcw className="w-4 h-4" />Restore</button><details className="relative"><summary aria-label="Deleted note options" className={button + ' cursor-pointer list-none'}><MoreVertical className="size-5" /></summary><div className="absolute right-0 z-10 w-max rounded-lg bg-white p-1 shadow-lg dark:bg-slate-800"><button className={button + ' text-rose-600 dark:text-rose-400'} disabled={busy} onClick={() => void permanentlyDelete(note)}><Trash2 className="w-4 h-4" />Delete</button></div></details></div>}</>
      : <NoteCard note={note} onOpen={() => openEditor(note)} />}
  </article>)}</div>;
  const color = colorOf(editor?.color);
  return <section role="dialog" aria-modal="true" aria-label="Notepad" data-note-editor={editor ? true : undefined} data-no-swipe className="ui-viewport-screen fixed inset-0 z-[180] flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (menuOpen) closeMenu(); else if (paletteOpen) setPaletteOpen(false); else if (editor) closeEditor(); else if (searchOpen || query) closeSearch(); else if (trash) closeTrash(); else if (!lock.current) onClose(); }
    if (e.key === 'Tab') {
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, summary')).filter(x => x.offsetParent !== null);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  }}><div className={'flex min-h-0 flex-1 flex-col ' + (editor ? color.screen : '')}>
    <header className={'shrink-0 pt-[var(--app-safe-top)] ' + (editor ? '' : 'border-b border-slate-200 dark:border-slate-800')}><div className="max-w-4xl mx-auto flex items-center gap-2 px-3 py-2">
      {/* Search replaces the header row, like the app's top bar search. */}
      {!editor && (searchOpen || !!query) ? <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input ref={searchInput} type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label="Find notes" value={query} onChange={e => setQuery(e.target.value)} placeholder={trash ? 'Search deleted notes' : 'Search notes'} className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 dark:text-white [&::-webkit-search-cancel-button]:hidden" />
        <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => { if (query) { setQuery(''); searchInput.current?.focus(); } else closeSearch(); }} aria-label={query ? 'Clear search' : 'Close note search'} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
      </div> : <>
      <button ref={closeButton} className={button} aria-label={editor || trash ? 'Back to notes' : 'Close notepad'} disabled={busy} onClick={() => editor ? closeEditor() : trash ? closeTrash() : onClose()}><ArrowLeft className="w-5 h-5" /></button>
      <h2 className={editor ? "sr-only" : "text-lg font-semibold flex-1"}>{editor ? offlineNotes ? 'Note' : 'Edit note' : trash ? 'Recently deleted' : 'Notepad'}</h2>
      {editor ? <>
        <span className="flex-1" />
        {!offline && <button className={button} aria-label={editor.pinned ? 'Unpin note' : 'Pin note'} aria-pressed={editor.pinned} disabled={busy} onClick={() => edit({ pinned: !editor.pinned })}><Pin className={'size-5 ' + (editor.pinned ? 'fill-current' : '')} /></button>}
      </> : <>
        <button className={button} aria-label="Search notes" onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchInput.current?.focus()); }}><Search className="w-5 h-5" /></button>
        {!trash && <button className={button} aria-label={layout === 'grid' ? 'List view' : 'Grid view'} onClick={toggleLayout}>{layout === 'grid' ? <Rows3 className="size-5" /> : <LayoutGrid className="size-5" />}</button>}
        {!offlineNotes && (trash ? notes.some(note => note.deleted_at) && <details className="relative"><summary aria-label="Recently deleted options" className={button + ' cursor-pointer list-none'}><MoreVertical className="size-5" /></summary><div className="absolute right-0 z-10 w-max rounded-lg bg-white p-1 shadow-lg dark:bg-slate-800"><button className={button + ' text-rose-600 dark:text-rose-400'} disabled={busy} onClick={() => void permanentlyDelete()}>Delete all</button></div></details> : <button className={button} aria-label="Recently deleted" onClick={() => { closeSearch(); setTrash(true); }}><History className="w-5 h-5" /></button>)}
      </>}
      </>}
    </div></header>
    {error && <p role="alert" className="max-w-4xl mx-auto w-full px-4 py-2 text-sm text-rose-700 dark:text-rose-300">{error}{supperRequest > handledSupper.current ? <button className="ml-3 underline" onClick={() => setRetry(v => v + 1)}>Retry</button> : editor ? !offline && <button className="ml-3 underline" onClick={() => { setSaveState('idle'); void flush(); }}>Retry</button> : <button className="ml-3 underline" onClick={() => void refresh()}>Retry</button>}</p>}
    {offline && <p role="status" className="max-w-4xl mx-auto w-full px-4 py-2 text-sm text-slate-600 dark:text-slate-300">
      {dirty ? 'Offline. Your draft is still open. Reconnect to save it.' : 'Offline. Your notes are read-only.'}
    </p>}
    {editor ? <>
      <div className="min-h-0 flex-1 overflow-y-auto"><div className="max-w-4xl mx-auto w-full min-h-full flex flex-col px-4">
        <input aria-label="Note title" maxLength={200} disabled={busy} readOnly={offline} value={editor.title} onChange={e => edit({ title: e.target.value })} placeholder="Title" className="w-full shrink-0 bg-transparent text-xl font-semibold py-4 outline-none placeholder:text-current placeholder:opacity-50" />
        {editor.checklist
          ? <ChecklistEditor body={editor.body} readOnly={offline || busy} onChange={body => edit({ body })} />
          : <textarea aria-label="Note text" maxLength={200000} disabled={busy} readOnly={offline} value={editor.body} onChange={e => edit({ body: e.target.value })} placeholder="Note" className="flex-1 min-h-[50vh] w-full resize-none bg-transparent text-lg leading-relaxed outline-none pb-6 placeholder:text-current placeholder:opacity-50" />}
      </div></div>
      {paletteOpen && !offline && <div role="group" aria-label="Note colours" className="shrink-0 overflow-x-auto px-3 py-2"><div className="mx-auto flex w-max gap-2">
        {NOTE_COLORS.map(option => <button key={option.id} aria-label={option.name} aria-pressed={editor.color === option.id} onClick={() => edit({ color: option.id })}
          className={'flex size-10 shrink-0 items-center justify-center rounded-full border-2 ' + option.card + ' ' + (editor.color === option.id ? '!border-indigo-600 dark:!border-indigo-300' : 'border-black/15 dark:border-white/20')}>
          {editor.color === option.id && <Check className="size-4" />}
        </button>)}
      </div></div>}
      <div className="shrink-0 pb-[var(--app-safe-bottom)]"><div className="max-w-4xl mx-auto flex items-center gap-1 px-2 py-1">
        {!offline && <>
          <button className={button} aria-label="Note colour" aria-expanded={paletteOpen} disabled={busy} onClick={() => { setMenuOpen(false); setPaletteOpen(value => !value); }}><Palette className="size-5" /></button>
          <button className={button} aria-label={editor.checklist ? 'Hide checkboxes' : 'Show checkboxes'} aria-pressed={editor.checklist} disabled={busy} onClick={toggleChecklist}><ListChecks className="size-5" /></button>
        </>}
        <span aria-live="polite" className="min-w-0 flex-1 truncate text-center text-xs opacity-70">{saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved' : dirty && !offline ? '' : editedLabel(editor.original?.updated_at)}</span>
        {editor.original && !offline ? <div className="relative">
          {menuOpen && <><button aria-label="Close note options" className="fixed inset-0 z-10 cursor-default" onClick={closeMenu} />
            <div className="absolute bottom-full right-0 z-20 w-48 rounded-xl bg-white p-1 text-slate-900 shadow-lg dark:bg-slate-800 dark:text-slate-100">
              <button className={button + ' w-full justify-start'} disabled={busy} onClick={() => { closeMenu(); void removeOrRestore(editor.original!, true); }}><Trash2 className="size-4" />Delete note</button>
            </div></>}
          <button ref={menuButton} aria-label="Note options" aria-expanded={menuOpen} className={button} disabled={busy} onClick={() => { setPaletteOpen(false); setMenuOpen(value => !value); }}><MoreVertical className="size-5" /></button>
        </div> : <span className="min-w-11" />}
      </div></div>
    </> : <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10"><div className="max-w-4xl mx-auto">
      {!trash && !offline && <div className="mx-auto mt-3 flex max-w-xl items-center rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <button aria-label="Add note" className="min-h-12 flex-1 px-4 text-left text-slate-500 dark:text-slate-400" onClick={() => openEditor()}>Take a note…</button>
        <button aria-label="Add list" className={button + ' mr-1 text-slate-500 dark:text-slate-400'} onClick={() => openEditor(undefined, true)}><ListChecks className="size-5" /></button>
      </div>}
      {trash && source.some(note => note.deleted_at) && <p className="pt-3 text-sm text-slate-500 dark:text-slate-400">Notes are permanently deleted after 30 days.</p>}
      {!offline && loading && <p role="status" className="py-4 text-sm text-slate-500">Loading notes…</p>}
      {(offline || !loading) && !visible.length && <p className="py-12 text-center text-slate-500">{query ? 'No matching notes.' : trash ? 'No deleted notes.' : 'Notes you add appear here.'}</p>}
      {pinned.length > 0 && <><h3 className="px-1 pb-2 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Pinned</h3>{renderCards(pinned)}</>}
      {others.length > 0 && <>{pinned.length > 0 && <h3 className="px-1 pb-2 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Others</h3>}<div className={pinned.length ? '' : 'pt-3'}>{renderCards(others)}</div></>}
    </div></div>}
  </div></section>;
}
