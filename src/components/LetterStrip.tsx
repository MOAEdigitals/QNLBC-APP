import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface LetterStripProps {
  letters: Array<{ letter: string; index: number; empty: boolean }>;
  onPick: (index: number) => void;
}

const MIN_HEIGHT = 312;

/** A to Z beside the list it is placed in: tap a letter, or slide and let go, to jump there. */
export function LetterStrip({ letters, onPick }: LetterStripProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const dragging = useRef(false);

  // Sits between the top of the list and the New song button. The place does not change while scrolling.
  useLayoutEffect(() => {
    const place = () => {
      const strip = stripRef.current, list = strip?.parentElement;
      if (!strip || !list) return;
      const box = list.getBoundingClientRect();
      const header = document.querySelector('[data-app-header]')?.getBoundingClientRect().height ?? 56;
      const nav = document.querySelector('.app-bottom-nav')?.getBoundingClientRect().height ?? 68;
      const bottom = window.innerHeight - nav - 76;
      const top = Math.max(header + 4, Math.min(box.top + window.scrollY, bottom - MIN_HEIGHT));
      strip.style.top = `${top}px`;
      strip.style.height = `${Math.max(0, bottom - top)}px`;
      strip.style.left = `${Math.min(box.right - 8, window.innerWidth - 24)}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    if (stripRef.current?.parentElement) observer.observe(stripRef.current.parentElement);
    window.addEventListener('resize', place);
    return () => { observer.disconnect(); window.removeEventListener('resize', place); };
  }, []);

  useEffect(() => {
    if (active === null || dragging.current) return;
    const timer = setTimeout(() => setActive(null), 500);
    return () => clearTimeout(timer);
  }, [active]);

  const at = (clientY: number) => {
    const box = stripRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(letters.length - 1, Math.floor((clientY - box.top) / box.height * letters.length)));
  };
  const finish = (clientY: number) => {
    if (!dragging.current) return;
    dragging.current = false;
    const position = at(clientY);
    setActive(null);
    onPick(letters[position].index);
  };

  return (
    <div ref={stripRef} data-letter-strip role="group" aria-label="Jump to letter"
      className="fixed z-20 flex w-6 touch-none select-none flex-col text-[10px] font-bold leading-none text-blue-700 dark:text-blue-300"
      onPointerDown={event => { event.preventDefault(); dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); setActive(at(event.clientY)); }}
      onPointerMove={event => { if (dragging.current) setActive(at(event.clientY)); }}
      onPointerUp={event => finish(event.clientY)}
      onPointerCancel={() => { dragging.current = false; setActive(null); }}>
      {letters.map(({ letter, index, empty }, position) => (
        <button key={letter} type="button" tabIndex={-1} aria-label={`Jump to ${letter === '#' ? 'numbers and symbols' : letter}`}
          // Pointer taps are handled above; this is for screen readers, which click without a pointer.
          onClick={event => { if (event.detail === 0) onPick(index); }}
          style={{ minHeight: 0 }}
          className="flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center border-0 bg-transparent p-0">
          <span className={`flex size-4 items-center justify-center rounded-full ${active === position ? 'bg-blue-600 text-white' : empty ? 'opacity-35' : ''}`}>{letter}</span>
        </button>
      ))}
      {active !== null && (
        <div aria-hidden="true" style={{ top: `${(active + 0.5) / letters.length * 100}%` }}
          className="pointer-events-none absolute right-8 flex size-14 -translate-y-1/2 items-center justify-center rounded-full bg-blue-600 text-2xl font-extrabold text-white shadow-lg">
          {letters[active].letter}
        </div>
      )}
    </div>
  );
}
