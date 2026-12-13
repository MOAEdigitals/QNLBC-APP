import React, { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import { isTopModal, useModalFocus } from '../hooks/useModalFocus';

export function BottomSheet({ open, title, children, onClose, onBack, role = 'dialog', dismissible = true, light = false, riseFrom, tall = false, compact = false, swipeAnywhere = false }: {
  open: boolean; title: string; children: React.ReactNode; onClose: () => void;
  onBack?: () => void; role?: 'dialog' | 'alertdialog'; dismissible?: boolean;
  /** Lighter backdrop so the page behind (e.g. the Bible text) stays readable. */
  light?: boolean;
  /** Pixels of the screen bottom a dragged panel already covered: the sheet starts there instead of rising from the edge. */
  riseFrom?: number;
  /** Opens at a fixed tall height, so content that arrives later (Bible Study notes) never makes the sheet jump. */
  tall?: boolean;
  /** The Bible verse sheet's own look: small centred title and close button, so Study keeps the collapsed sheet's layout. */
  compact?: boolean;
  /** Swipe down from anywhere on the sheet (not just its top bar) to close it, once its content is scrolled to the top. */
  swipeAnywhere?: boolean;
}) {
  const id = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; time: number } | null>(null);
  const closing = useRef(false);
  const canDismiss = useRef(dismissible); canDismiss.current = dismissible;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Continue a drag hand-off (the Bible verse sheet pulled up into Study): start where the finger left it, then settle.
  useLayoutEffect(() => {
    const node = sheet.current;
    if (!open || !node || !riseFrom) return;
    const start = Math.max(0, node.getBoundingClientRect().height - riseFrom);
    node.style.animation = 'none';
    if (!start || typeof node.animate !== 'function') return;
    const motion = node.animate([{ transform: `translateY(${start}px)` }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
    return () => motion.cancel();
  }, [open]);
  const [leaving, setLeaving] = useState(false);
  const [present, setPresent] = useState(open);
  const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // Selection-driven closes get the same exit transition as backdrop/back closes.
  useLayoutEffect(() => {
    if (open) { setPresent(true); setLeaving(false); return; }
    if (!present || reduceMotion || leaving) { setPresent(false); return; }
    setLeaving(true);
    const exit = setTimeout(() => setPresent(false), 180);
    return () => clearTimeout(exit);
  }, [open, reduceMotion]);
  const close = () => {
    if (closing.current || !canDismiss.current) return;
    closing.current = true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    setLeaving(true);
    timer.current = setTimeout(onClose, 180);
  };
  useBackLayer(open, () => { if (onBack) onBack(); else close(); });
  const closeRef = useRef(close); closeRef.current = close;
  // Swipe down anywhere on the card (Marius, Dec 13). The sheet follows the finger directly (no re-render per move),
  // only when its content is already at the top, so scrolling up inside Study still scrolls the notes.
  useEffect(() => {
    const node = sheet.current;
    if (!open || !swipeAnywhere || !node) return;
    const body = () => node.querySelector<HTMLElement>('.ui-sheet-body');
    let track: { x: number; y: number; time: number; atTop: boolean; active: boolean; distance: number } | null = null;
    const start = (event: TouchEvent) => {
      const target = event.target as Element;
      if (event.touches.length !== 1 || target.closest('.ui-sheet-header, input, textarea, select, [contenteditable=true]')) { track = null; return; }
      const touch = event.touches[0];
      track = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, atTop: (body()?.scrollTop ?? 0) <= 0, active: false, distance: 0 };
    };
    const move = (event: TouchEvent) => {
      if (!track) return;
      const touch = event.touches[0];
      const dy = touch.clientY - track.y, dx = touch.clientX - track.x;
      if (!track.active) {
        if (track.atTop && (body()?.scrollTop ?? 0) <= 0 && dy > 8 && dy > Math.abs(dx)) { track.active = true; track.y += 8; }
        else if (Math.abs(dy) > 8 || Math.abs(dx) > 8) { track = null; return; }
        else return;
      }
      event.preventDefault();
      track.distance = Math.max(0, touch.clientY - track.y);
      node.style.transition = 'none';
      node.style.transform = `translateY(${track.distance}px)`;
    };
    const end = (event: TouchEvent) => {
      const done = track; track = null;
      if (!done?.active) return;
      const speed = done.distance / Math.max(1, event.timeStamp - done.time);
      node.style.transition = '';
      if (done.distance > 90 || (done.distance > 30 && speed > .55)) closeRef.current();
      else node.style.transform = '';
    };
    node.addEventListener('touchstart', start, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);
    return () => {
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', end);
    };
  }, [open, swipeAnywhere, present]);
  useModalFocus(sheet, open, close, '[data-sheet-focus]');
  useEffect(() => {
    if (!open) return;
    closing.current = false; setLeaving(false); setOffset(0);
    const key = (event: KeyboardEvent) => {
      if (!isTopModal(sheet.current)) return;
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && !(event.target as HTMLElement).matches('input, textarea, [contenteditable=true]')) {
        const options = Array.from(sheet.current?.querySelectorAll<HTMLButtonElement>('.ui-sheet-option:not(:disabled), [role="menuitemradio"]:not(:disabled)') || []);
        const current = options.indexOf(document.activeElement as HTMLButtonElement);
        if (options.length && (current >= 0 || ['ArrowDown', 'ArrowUp'].includes(event.key))) {
          event.preventDefault(); event.stopImmediatePropagation();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
          options[next]?.focus();
        }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null; closing.current = false;
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  if (!open && (!present || reduceMotion)) return null;
  return createPortal(<div className="ui-bottom-sheet-backdrop" data-light={light || undefined} inert={!open} data-leaving={leaving || undefined} data-no-swipe onPointerDown={event => { if (event.target === event.currentTarget) close(); }}>
    <div ref={sheet} role={role} aria-modal="true" aria-labelledby={id} tabIndex={-1} className="ui-bottom-sheet" data-leaving={leaving || undefined} style={{ ...(offset ? { transform: `translateY(${offset}px)`, transition: dragging ? 'none' : undefined } : {}), ...(tall ? { height: '88%' } : {}) }}>
      <header className="ui-sheet-header" style={compact ? { padding: '.25rem .75rem 0', borderBottom: 0 } : undefined} onPointerDown={event => {
        if (event.button !== 0 || (event.target as Element).closest('button')) return;
        drag.current = { y: event.clientY, time: event.timeStamp }; setDragging(true); event.currentTarget.setPointerCapture?.(event.pointerId);
      }} onPointerMove={event => { if (drag.current) setOffset(Math.max(0, event.clientY - drag.current.y)); }} onPointerUp={event => {
        const start = drag.current; drag.current = null; setDragging(false); if (!start) return;
        const distance = event.clientY - start.y;
        if (distance > 72 || (distance > 30 && distance / Math.max(1, event.timeStamp - start.time) > .55)) close();
        else setOffset(0);
      }} onPointerCancel={() => { drag.current = null; setDragging(false); setOffset(0); }}>
        {compact ? <>
          <div aria-hidden="true" className="mx-auto mt-1 mb-2 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
          <div className="flex items-center gap-2 ps-11"><h2 id={id} className="min-w-0 flex-1 truncate text-center text-sm font-semibold">{title}</h2><button type="button" aria-label={`Close ${title}`} disabled={!dismissible} onClick={close} className="grid size-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="size-4" /></button></div>
        </> : <>
          <div aria-hidden="true" className="ui-sheet-handle" />
          <div className="flex items-center justify-between gap-3"><h2 id={id} className="min-w-0 font-bold text-lg">{title}</h2><button type="button" aria-label={`Close ${title}`} disabled={!dismissible} onClick={close} className="ui-sheet-close"><X className="h-5 w-5" /></button></div>
        </>}
      </header>
      <div className="ui-sheet-body" style={compact ? { padding: '.5rem .75rem 1rem' } : undefined}>{children}</div>
    </div>
  </div>, document.body);
}
