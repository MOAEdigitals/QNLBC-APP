import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { outlineSlides } from './formatting';

/** Full-screen projection of a sermon outline for the AVP laptop: one point per screen, large text on black. */
export default function OutlineProjection({ title, preacher, renderedHtml, onClose }: { title: string; preacher: string; renderedHtml: string; onClose: () => void }) {
  const slides = useMemo(() => outlineSlides(renderedHtml), [renderedHtml]);
  const total = slides.length + 1; // title slide first
  const [index, setIndex] = useState(0);
  const surface = useRef<HTMLDivElement>(null);
  const move = (step: number) => setIndex(current => Math.min(total - 1, Math.max(0, current + step)));
  useBackLayer(true, onClose);
  useEffect(() => {
    surface.current?.focus();
    const element = surface.current;
    // Fullscreen is best effort: the reader asked for it with a tap, but some browsers refuse.
    if (element?.requestFullscreen && !document.fullscreenElement) void element.requestFullscreen().catch(() => {});
    return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);
  function onKeyDown(event: React.KeyboardEvent) {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) { event.preventDefault(); move(1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(event.key)) { event.preventDefault(); move(-1); }
    else if (event.key === 'Home') setIndex(0);
    else if (event.key === 'End') setIndex(total - 1);
    else if (event.key === 'Escape') { event.preventDefault(); onClose(); }
  }
  const control = 'grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30';
  return (
    <div ref={surface} role="dialog" aria-modal="true" aria-label={`Projecting ${title}`} tabIndex={-1} data-no-swipe onKeyDown={onKeyDown}
      className="fixed inset-0 z-[80] flex flex-col bg-black text-white outline-none">
      <button type="button" aria-label="Previous point" className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize" onClick={() => move(-1)} />
      <button type="button" aria-label="Next point" className="absolute inset-y-0 right-0 w-2/3 cursor-e-resize" onClick={() => move(1)} />
      <div className="pointer-events-none flex flex-1 items-center justify-center overflow-hidden px-[6vw] py-[6vh]">
        {index === 0
          ? <div className="text-center"><h1 className="text-[clamp(36px,7vw,96px)] font-bold leading-tight">{title}</h1><p className="mt-6 text-[clamp(20px,3vw,40px)] text-white/70">{preacher}</p></div>
          : <div className="sermon-prose projection-slide w-full max-w-[1400px] text-[clamp(26px,4.4vw,64px)] leading-snug" dangerouslySetInnerHTML={{ __html: slides[index - 1] }} />}
      </div>
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 pb-[max(1rem,var(--app-safe-bottom,0px))] text-sm text-white/60">
        <button type="button" className={control} aria-label="Close projection" onClick={onClose}><X className="size-5" /></button>
        <span aria-live="polite">{index + 1} / {total}</span>
        <span className="flex gap-2">
          <button type="button" className={control} aria-label="Previous" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft className="size-5" /></button>
          <button type="button" className={control} aria-label="Next" disabled={index === total - 1} onClick={() => move(1)}><ChevronRight className="size-5" /></button>
        </span>
      </div>
    </div>
  );
}
