import { CopyIcon as Copy } from '../../components/AnimatedIcons';
import { useScreenRefresh } from '../../hooks/usePullToRefresh';
import { copyWithFeedback } from '../../services/clipboard';
import { SheetDateField } from '../../components/SheetDateField';
import { confirmAction } from '../../services/appDialogs';
import { CardDate } from '../../components/CardDate';
import { CardActions } from '../../components/CardActions';
import { UpcomingBadge } from '../../components/UpcomingBadge';
import { upcomingCardStatuses } from '../../utils/upcomingCards';
import { useBackLayer } from '../../hooks/useBackLayer';
import { monthList } from '../../components/MonthSeparators';
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Plus, ArrowLeft, Pencil, X, FileText, Search, Paperclip, Trash2, Presentation } from 'lucide-react';
import type { UserAccount } from '../../types';
import { parseDate, formatDateStr, getNextSundayStr, getTodayStr } from '../../utils/dateUtils';
import { generateUUID } from '../../services/supabaseData';
import { groupSermonArchive, listSermons, sermonPayload, sermonSearchSnippet } from './model';
import type { SermonOutline, SermonInput, SermonAttachment } from './model';
import { loadSermons, saveSermon, deleteSermon } from './data';
import { uploadSermonFile, validateSermonFile, removeUnusedSermonFiles } from './attachments';
import { colorOutlineVerses, renderOutline, sanitizeOutline } from './formatting';
import RichOutlineEditor from './RichOutlineEditor';
import { useHeaderSearch } from '../../components/HeaderSearch';
const AttachmentViewer = lazy(() => import('./AttachmentViewer'));
const OutlineProjection = lazy(() => import('./OutlineProjection'));
const field = 'w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 text-slate-900 dark:text-white';
const action = 'min-h-11 px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40';
const readerAction = 'min-h-11 w-10 sm:w-auto sm:px-3 rounded-xl text-sm font-medium flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40';
const primary = 'min-h-11 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-50';
interface OutlineEditor { input: SermonInput; original?: SermonOutline; newId: string }
interface PendingFile { id: string; file: File }

export default function SermonOutlines({ currentUser, collapseSignal, initialRows, onRowsChange, readOnly = false, onContentChanged, pendingVerse, onVerseHandled, openId, onOpenHandled }: {
  currentUser: UserAccount | null; collapseSignal?: number; initialRows?: SermonOutline[]; onRowsChange?: (rows: SermonOutline[]) => void;
  readOnly?: boolean; onContentChanged?: () => void; pendingVerse?: string; onVerseHandled?: () => void;
  /** Opens this outline in the reader once it is loaded (This Sunday card, Setlist link). */
  openId?: string | null; onOpenHandled?: () => void;
}) {
  const [rows, setRows] = useState<SermonOutline[]>(() => initialRows || []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(initialRows !== undefined);
  const [search, setSearch] = useState('');
  useHeaderSearch({ value: search, onChange: setSearch, placeholder: 'Search sermons', label: 'Search outlines' });
  const [today, setToday] = useState(getTodayStr);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [source, setSource] = useState('outline');
  const [fontSize, setFontSize] = useState(19);
  const [copyMessage, setCopyMessage] = useState('');
  const [projecting, setProjecting] = useState(false);
  const [editor, setEditor] = useState<OutlineEditor | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [checkingFiles, setCheckingFiles] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveLabel, setSaveLabel] = useState('Saving…');
  const saveLock = useRef(false);
  const alive = useRef(false);
  const loadingLock = useRef(false);
  const surface = useRef<HTMLDivElement>(null);
  const lastProcessedSignalRef = useRef<number>(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const isAdmin = currentUser?.role === 'admin';
  const canAdd = !readOnly && !!currentUser?.active && (isAdmin || !!currentUser?.permissions?.canAdd);
  const canEdit = (row: SermonOutline) => !readOnly && !!currentUser?.active && (isAdmin || (row.author_id === currentUser.id && !!currentUser.permissions?.canEdit));
  const canDelete = (row: SermonOutline) => !readOnly && !!currentUser?.active && (isAdmin || (row.author_id === currentUser.id && !!currentUser.permissions?.canDelete));
  const selected = rows.find(row => row.id === selectedId);
  const { current, archive } = groupSermonArchive(rows, today, search);
  const visibleCount = current.length + archive.length;
  const [archiveOpen, setArchiveOpen] = useState(false);
  const upcoming = upcomingCardStatuses(rows, row => row.service_date, today);
  const attachments = selected?.attachments || [];
  const activeAttachment = attachments.find(item => item.id === source);
  const fullScreen = !!selected || !!editor;
  useEffect(() => { if (ready) onRowsChange?.(rows); }, [ready, rows, onRowsChange]);

  async function refresh() {
    if (readOnly || loadingLock.current) return;
    loadingLock.current = true; setLoading(true);
    try {
      const result = await loadSermons();
      if (alive.current) { setRows(result); setReady(true); setError(''); }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Unable to load sermons.');
    } finally {
      loadingLock.current = false;
      if (alive.current) setLoading(false);
    }
  }
  useScreenRefresh(refresh);
  useEffect(() => {
    alive.current = true; void refresh();
    const onFocus = () => { setToday(getTodayStr()); void refresh(); };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 60000);
    return () => { alive.current = false; window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!selected || editor) return;
    if (source === 'outline' && !selected.outline.trim() && attachments.length) setSource(attachments[0].id);
    else if (source !== 'outline' && !activeAttachment) setSource(selected.outline.trim() ? 'outline' : attachments[0]?.id || 'outline');
  }, [selected, source, editor]);
  useEffect(() => {
    if (!fullScreen) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    surface.current?.focus();
    return () => { document.body.style.overflow = oldOverflow; previous?.focus(); };
  }, [fullScreen]);

  function openSermon(row: SermonOutline) {
    setSource(row.outline.trim() ? 'outline' : row.attachments?.[0]?.id || 'outline');
    setSelectedId(row.id); setCopyMessage('');
  }
  useEffect(() => {
    // Wait for the fresh list (a cached list may not hold a new outline yet).
    if (!openId || !ready || (loading && !readOnly)) return;
    const row = rows.find(item => item.id === openId);
    if (row && !editor) openSermon(row);
    onOpenHandled?.();
  }, [openId, ready, loading, rows]);
  function closeReader() { setSelectedId(null); setCopyMessage(''); setProjecting(false); }
  async function closeEditor() {
    if (saveLock.current || checkingFiles || !editor) return;
    const original = editor.original;
    const dirty = original
      ? ['service_date', 'title', 'preacher', 'outline', 'outline_html'].some(key => (editor.input[key as keyof SermonInput] || '') !== (original[key as keyof SermonInput] || ''))
        || JSON.stringify(editor.input.attachments || []) !== JSON.stringify(original.attachments || []) || pendingFiles.length > 0
      : !!editor.input.title || !!editor.input.preacher || !!editor.input.outline || !!editor.input.attachments?.length || pendingFiles.length > 0;
    if (dirty && !(await confirmAction('Discard your unsaved changes?'))) return;
    const originalPaths = new Set(original?.attachments?.map(item => item.path));
    void removeUnusedSermonFiles((editor.input.attachments || []).filter(item => !originalPaths.has(item.path)).map(item => item.path));
    setEditor(null); setPendingFiles([]); setSaveError('');
  }
  function startNew() {
    setSaveError(''); setPendingFiles([]);
    setEditor({ newId: generateUUID(), input: { service_date: getNextSundayStr(), title: '', preacher: '', outline: pendingVerse || '', outline_html: '', attachments: [], is_done: false, status: 'draft' } });
    if (pendingVerse) onVerseHandled?.();
  }
  function startEdit(row: SermonOutline) {
    setSaveError(''); setPendingFiles([]);
    const outline = pendingVerse ? [row.outline, pendingVerse].filter(Boolean).join('\n\n') : row.outline;
    const outlineHtml = pendingVerse ? [renderOutline(row.outline_html, row.outline), renderOutline('', pendingVerse)].join('') : row.outline_html;
    setEditor({ newId: row.id, original: row, input: { service_date: row.service_date, title: row.title, preacher: row.preacher, outline, outline_html: outlineHtml, attachments: row.attachments || [], is_done: !!row.is_done, status: row.status } });
    if (pendingVerse) onVerseHandled?.();
  }
  async function addFiles(files: File[]) {
    if (!editor || saveLock.current || checkingFiles) return;
    setCheckingFiles(true); setSaveError('');
    try {
      if ((editor.input.attachments?.length || 0) + pendingFiles.length + files.length > 10) throw new Error('You can attach up to 10 files per sermon.');
      for (const file of files) await validateSermonFile(file);
      setPendingFiles(previous => [...previous, ...files.map(file => ({ id: generateUUID(), file }))]);
    } catch (e) { setSaveError(e instanceof Error ? e.message : 'Unable to attach these files.'); }
    finally { setCheckingFiles(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function submit(status: SermonInput['status']) {
    if (!editor || !currentUser || saveLock.current || checkingFiles) return;
    saveLock.current = true; setSaving(true); setSaveError(''); setSaveLabel('Saving…');
    let uploaded = [...(editor.input.attachments || [])];
    try {
      // Validate before uploading. Pending files count as content but are not persisted as metadata yet.
      sermonPayload({ ...editor.input, attachments: [...uploaded, ...pendingFiles.map(item => ({ id: item.id, name: item.file.name, path: '', size: item.file.size, kind: item.file.name.toLowerCase().endsWith('.pdf') ? 'pdf' as const : 'docx' as const }))] });
      for (const item of pendingFiles) {
        setSaveLabel('Uploading…');
        const attachment = await uploadSermonFile(item.file, editor.original?.author_id || currentUser.id, editor.newId);
        uploaded = [...uploaded, attachment];
        setEditor(previous => previous ? { ...previous, input: { ...previous.input, attachments: uploaded } } : previous);
        setPendingFiles(previous => previous.filter(file => file.id !== item.id));
      }
      setSaveLabel('Saving…');
      const input = { ...editor.input, outline_html: colorOutlineVerses(editor.input.outline_html, editor.input.outline), attachments: uploaded, status };
      const saved = await saveSermon(input, currentUser.id, editor.original, editor.newId);
      if (!alive.current) return;
      onContentChanged?.();
      setRows(previous => [...previous.filter(row => row.id !== saved.id), saved]);
      const savedPaths = new Set(saved.attachments?.map(item => item.path));
      void removeUnusedSermonFiles((editor.original?.attachments || []).filter(item => !savedPaths.has(item.path)).map(item => item.path));
      setEditor(null); setPendingFiles([]); openSermon(saved);
    } catch (e) {
      if (alive.current) setSaveError(e instanceof Error ? e.message : 'Unable to save. Your outline and attachments are still here.');
    } finally { saveLock.current = false; if (alive.current) setSaving(false); }
  }
  async function removeSelected(row = selected) {
    if (!row || !canDelete(row) || saveLock.current) return;
    if (!(await confirmAction(`Delete “${row.title}”? This cannot be undone.`))) return;
    saveLock.current = true; setSaving(true); setCopyMessage('');
    try {
      await deleteSermon(row);
      onContentChanged?.();
      setRows(previous => previous.filter(item => item.id !== row.id));
      if (selectedId === row.id) closeReader();
      void removeUnusedSermonFiles((row.attachments || []).map(item => item.path));
    } catch (e) { const message = e instanceof Error ? e.message : 'Unable to delete this sermon.'; setError(message); setCopyMessage(message); }
    finally { saveLock.current = false; setSaving(false); }
  }
  async function copy() {
    if (!selected) return;
    const copied=await copyWithFeedback(selected.outline, 'Outline copied.', selected.outline_html ? sanitizeOutline(selected.outline_html) : undefined);
    setCopyMessage(copied ? 'Copied.' : 'Copy unavailable. Select the outline text and copy it.');
  }
  useBackLayer(!!editor, closeEditor);
  useBackLayer(!!selected, () => { if (!saveLock.current) closeReader(); });
  useEffect(() => {
    if (!collapseSignal || collapseSignal === lastProcessedSignalRef.current) return;
    lastProcessedSignalRef.current = collapseSignal;
    if (editor) { closeEditor(); return; }
    if (selected) { if (!saveLock.current) closeReader(); return; }
    setArchiveOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [collapseSignal, editor, selected]);
  function screenKeys(event: React.KeyboardEvent) {
    if (event.key === 'Escape') { event.stopPropagation(); if (editor) closeEditor(); else if (!saveLock.current) closeReader(); }
    if (event.key === 'Tab') {
      const controls = Array.from(surface.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [contenteditable="true"], select, iframe') || []).filter(item => item.offsetParent !== null);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === surface.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === surface.current)) { event.preventDefault(); first?.focus(); }
    }
  }
  function renderCards(items: SermonOutline[]) {
    return <div className="space-y-2.5">{monthList(items, row => row.service_date, ['outline', 'outlines'], { hidden: !!search.trim() }).render(row => {
      const past = row.service_date < today;
      const snippet = sermonSearchSnippet(row, search);
      return <div key={row.id} data-upcoming-card={row.service_date === today ? 'today' : upcoming.get(row.id)} className={`app-date-card relative w-full text-left p-3 min-w-0 rounded-2xl border transition-colors cursor-pointer flex gap-3 items-center ${past ? 'bg-slate-100/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-800/70' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400'}`}>
        <button type="button" onClick={() => pendingVerse && canEdit(row) ? startEdit(row) : openSermon(row)} className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer">
        <CardDate date={row.service_date} />
        <div className="flex-1 min-w-0"><div className="flex min-w-0 items-center gap-1.5"><h3 className={`app-card-title min-w-0 truncate text-sm sm:text-base ${past ? 'font-bold text-slate-500 dark:text-slate-400' : 'font-black text-slate-900 dark:text-white'}`}>{row.title}</h3><UpcomingBadge status={row.service_date === today ? 'today' : upcoming.get(row.id)} />{row.status === 'draft' && <span className="text-[10px] font-semibold shrink-0 text-amber-600">Draft</span>}</div><div className="app-card-secondary mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><span className="min-w-0 truncate">{row.preacher}</span></div>{snippet && <p className="outline-search-snippet mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">{snippet.before}<mark className="rounded bg-amber-100 text-slate-950 dark:bg-amber-200">{snippet.match}</mark>{snippet.after}</p>}</div>
        {!!row.attachments?.length && <span className="flex items-center gap-1 text-xs text-slate-400 shrink-0" aria-label={`${row.attachments.length} attachments`}><Paperclip className="w-3 h-3" />{row.attachments.length}</span>}
        </button>
        <CardActions label="Outline" disabled={saving} onEdit={canEdit(row) ? () => startEdit(row) : undefined} onDelete={canDelete(row) ? () => void removeSelected(row) : undefined} />
      </div>;
    })}</div>;
  }
  return <div className="outlines-screen space-y-4 text-slate-900 dark:text-white">
    {pendingVerse && !fullScreen && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
      <span>Choose an outline you can edit{canAdd ? ', or add a new outline' : ''}, to insert the verse.</span>
      <button type="button" className={action} onClick={onVerseHandled}>Cancel</button>
    </div>}
    {error && !fullScreen && <p role="alert" className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200">{error}</p>}
    {canAdd && !fullScreen && <button type="button" disabled={!ready} aria-label="Add outline" title="Add outline" className="app-fab fixed bottom-20 sm:bottom-22 right-4 sm:right-6 md:right-8 z-30 w-14 h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 shadow-xl shadow-slate-900/30 dark:shadow-black/50 border border-slate-700/20 dark:border-slate-200/30 flex items-center justify-center transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white focus:ring-offset-2 disabled:opacity-40" onClick={startNew}><Plus className="w-6 h-6 stroke-[2.5]" /></button>}
    {loading && !ready && <p role="status" className="text-sm text-slate-500">Loading outlines…</p>}
    {ready && visibleCount === 0 && <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-8 text-center text-slate-500"><FileText className="w-8 h-8 mx-auto mb-2" /><p>{search ? 'No matching sermons.' : 'No sermons yet.'}</p></div>}
    {search.trim() ? renderCards(listSermons(rows, today, search)) : <>
    {current.length > 0 && <div className="space-y-2.5">{renderCards(current)}</div>}
    {archive.length > 0 && <details open={archiveOpen || !!search.trim()} onToggle={event => { if (!search.trim()) setArchiveOpen(event.currentTarget.open); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30">
      <summary className="min-h-12 cursor-pointer rounded-2xl px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-indigo-500">Imported / Older Outlines <span className="ml-1 text-slate-500 dark:text-slate-400">({archive.length})</span><span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">Before 2026</span></summary>
      <div className="space-y-2.5 px-3 pb-3">{renderCards(archive)}</div>
    </details>}
    </>}
    {selected && !editor && <div ref={surface} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="sermon-reader-title" className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-950 outline-none" onKeyDown={screenKeys}>
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 sm:px-5 pt-[var(--app-safe-top)]">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-1 py-1"><button type="button" className={readerAction} aria-label="Back to sermons" onClick={closeReader} disabled={saving}><ArrowLeft className="w-5 h-5" /></button><div className="flex gap-1">
          {source === 'outline' && <><button type="button" className={`${readerAction}`} aria-label="Decrease text size" disabled={fontSize <= 14} onClick={() => setFontSize(size => Math.max(14, size - 2))}>A−</button><button type="button" className={`${readerAction}`} aria-label="Increase text size" disabled={fontSize >= 32} onClick={() => setFontSize(size => Math.min(32, size + 2))}>A+</button><button type="button" className={readerAction} aria-label="Copy outline" title="Copy outline" onClick={() => void copy()}><Copy className="w-4 h-4" /></button><button type="button" className={readerAction} aria-label="Project outline" title="Project on the TV" disabled={!selected.outline.trim()} onClick={() => setProjecting(true)}><Presentation className="w-4 h-4" /></button></>}
          {canEdit(selected) && <><button type="button" className={readerAction} aria-label="Edit outline" title="Edit outline" disabled={saving} onClick={() => startEdit(selected)}><Pencil className="w-4 h-4" /></button></>}
          {canDelete(selected) && <button type="button" className={`${readerAction} text-rose-600 dark:text-rose-400`} aria-label="Delete outline" title="Delete outline" disabled={saving} onClick={() => void removeSelected()}><Trash2 className="w-4 h-4" /></button>}
        </div></div>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto pb-[var(--app-safe-bottom)]"><article className="max-w-4xl mx-auto px-4 sm:px-8 py-5 sm:py-8">
        <h2 id="sermon-reader-title" className="text-xl sm:text-2xl font-bold break-words">{selected.title}</h2><p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{selected.preacher} · {formatDateStr(selected.service_date)}</p>
        {(attachments.length > 1 || (attachments.length > 0 && !!selected.outline.trim())) && <div className="flex gap-2 overflow-x-auto py-4" aria-label="Sermon content">{selected.outline.trim() && <button type="button" className={`${action} shrink-0 ${source === 'outline' ? 'bg-slate-100 dark:bg-slate-800' : ''}`} aria-pressed={source === 'outline'} onClick={() => setSource('outline')}>Outline</button>}{attachments.map(item => <button key={item.id} type="button" className={`${action} shrink-0 ${source === item.id ? 'bg-slate-100 dark:bg-slate-800' : ''}`} aria-pressed={source === item.id} onClick={() => setSource(item.id)}><Paperclip className="w-4 h-4" />{item.name}</button>)}</div>}
        {copyMessage && <p role="status" className="text-sm mt-3">{copyMessage}</p>}
        {source === 'outline' && <div className="sermon-prose mt-6" style={{ fontSize, tabSize: 4 }} dangerouslySetInnerHTML={{ __html: renderOutline(selected.outline_html, selected.outline) }} />}
        {projecting && <Suspense fallback={null}><OutlineProjection title={selected.title} preacher={selected.preacher} renderedHtml={renderOutline(selected.outline_html, selected.outline)} onClose={() => setProjecting(false)} /></Suspense>}
        {activeAttachment && <div className="mt-5 bg-white text-slate-900 rounded-xl p-2 sm:p-4"><Suspense fallback={<p role="status">Loading viewer…</p>}><AttachmentViewer key={activeAttachment.path} attachment={activeAttachment} /></Suspense></div>}
      </article></div>
    </div>}
    {editor && <div ref={surface} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="sermon-editor-title" className="ui-viewport-screen fixed inset-0 z-50 flex flex-col overflow-hidden bg-white dark:bg-slate-950 outline-none" onKeyDown={screenKeys}>
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 pt-[var(--app-safe-top)]"><div className="max-w-4xl mx-auto flex justify-between items-center py-2"><h2 id="sermon-editor-title" className="font-semibold">{editor.original ? 'Edit outline' : 'Add outline'}</h2><button type="button" disabled={saving || checkingFiles} aria-label="Close editor" className={action} onClick={closeEditor}><X className="w-5 h-5" /></button></div></header>
      <form onSubmit={event => { event.preventDefault(); void submit('published'); }} autoComplete="off" data-form-type="other" className="flex flex-col flex-1 min-h-0">
        <div className="flex-1 min-h-0 overflow-y-auto"><div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
          <fieldset disabled={saving || checkingFiles} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-sm">Service date<SheetDateField required id="sermon-service-date" name="sermon_service_date" type="date" autoComplete="off" data-form-type="other" data-lpignore="true" className={`${field} mt-1`} value={editor.input.service_date} onChange={event => setEditor({ ...editor, input: { ...editor.input, service_date: event.target.value } })} /></label>
            <label className="block text-sm">Preacher<input required id="sermon-preacher" name="sermon_preacher" autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} data-form-type="other" data-lpignore="true" placeholder="Preacher's name" className={`${field} mt-1`} value={editor.input.preacher} onChange={event => setEditor({ ...editor, input: { ...editor.input, preacher: event.target.value } })} /></label>
            <label className="block text-sm sm:col-span-2">Sermon title<input required id="sermon-title" name="sermon_title" autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false} data-form-type="other" data-lpignore="true" className={`${field} mt-1`} value={editor.input.title} onChange={event => setEditor({ ...editor, input: { ...editor.input, title: event.target.value } })} /></label>
          </fieldset>
          <div><p className="text-sm mb-1">Outline</p><RichOutlineEditor key={editor.newId} html={editor.input.outline_html} text={editor.input.outline} disabled={saving || checkingFiles} onChange={(html, text) => setEditor(previous => previous ? { ...previous, input: { ...previous.input, outline_html: html, outline: text } } : previous)} /></div>
          <input ref={fileInput} type="file" multiple accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={event => void addFiles(Array.from(event.target.files || []))} />
          <button type="button" disabled={saving || checkingFiles} className={`${action} border border-slate-200 dark:border-slate-700`} onClick={() => fileInput.current?.click()}><Paperclip className="w-4 h-4" />{checkingFiles ? 'Checking files…' : 'Add attachment'}</button>
          {(editor.input.attachments || []).map(item => <div key={item.id} className="flex gap-2 items-center rounded-xl bg-slate-50 dark:bg-slate-900 p-3"><FileText className="w-4 h-4 shrink-0" /><span className="text-sm break-all flex-1">{item.name}</span><button type="button" disabled={saving} className={action} aria-label={`Remove ${item.name}`} onClick={() => {
            setEditor(previous => previous ? { ...previous, input: { ...previous.input, attachments: previous.input.attachments?.filter(file => file.id !== item.id) } } : previous);
            if (!editor.original?.attachments?.some(file => file.path === item.path)) void removeUnusedSermonFiles([item.path]);
          }}><X className="w-4 h-4" /></button></div>)}
          {pendingFiles.map(item => <div key={item.id} className="flex gap-2 items-center rounded-xl bg-slate-50 dark:bg-slate-900 p-3"><FileText className="w-4 h-4 shrink-0" /><span className="text-sm break-all flex-1">{item.file.name}</span><button type="button" disabled={saving} className={action} aria-label={`Remove ${item.file.name}`} onClick={() => setPendingFiles(previous => previous.filter(file => file.id !== item.id))}><X className="w-4 h-4" /></button></div>)}
          {saveError && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{saveError}</p>}
        </div></div>
        <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 px-3 sm:px-5 pb-[var(--app-safe-bottom)]"><div className="max-w-4xl mx-auto flex justify-end gap-2 py-3"><button type="button" disabled={saving || checkingFiles} className={action} onClick={closeEditor}>Cancel</button><button type="button" disabled={saving || checkingFiles} className={action} onClick={() => void submit('draft')}>{editor.original?.status === 'published' ? 'Make draft' : 'Save draft'}</button><button type="submit" disabled={saving || checkingFiles} className={primary}>{saving ? saveLabel : editor.original?.status === 'published' ? 'Save & publish' : 'Publish'}</button></div></footer>
      </form>
    </div>}
  </div>;
}
