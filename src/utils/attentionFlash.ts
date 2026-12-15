/**
 * "Scroll to and highlight": when a shortcut (Profile's Sunday to-do, a notification) opens a list,
 * the item it is about scrolls into view and pulses twice, so the eye finds it (Marius, Dec 15).
 */
const ATTRIBUTE = 'data-attention';
const PULSE_MS = 1700;

function pulse(elements: HTMLElement[]) {
  for (const element of elements) {
    element.removeAttribute(ATTRIBUTE);
    void element.offsetWidth; // restart the animation when the same item is flashed again
    element.setAttribute(ATTRIBUTE, '');
    window.setTimeout(() => element.removeAttribute(ATTRIBUTE), PULSE_MS);
  }
}

/**
 * Waits for the target to appear (the tab may still be loading or a card still expanding),
 * scrolls the first match to the middle of the screen, then pulses every match twice.
 * `ready` can hold the flash back, e.g. while a form is still open over the list.
 * Returns a cancel function.
 */
export function flashWhenReady(
  find: () => HTMLElement | HTMLElement[] | null | undefined,
  options: { timeout?: number; settle?: number; ready?: () => boolean } = {},
): () => void {
  const { timeout = 6000, settle = 420, ready = () => true } = options;
  const started = Date.now();
  let timer = 0;
  let cancelled = false;
  const lookup = () => { const found = find(); return (Array.isArray(found) ? found : found ? [found] : []).filter(element => element.isConnected); };
  const tick = () => {
    if (cancelled) return;
    const found = ready() ? lookup() : [];
    if (!found.length) {
      if (Date.now() - started < timeout) timer = window.setTimeout(tick, 100);
      return;
    }
    // Let the tab switch and any card expansion finish moving the page first.
    timer = window.setTimeout(() => {
      if (cancelled) return;
      const targets = lookup();
      if (!targets.length) return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      targets[0].scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      timer = window.setTimeout(() => { if (!cancelled) pulse(lookup()); }, reduce ? 0 : 350);
    }, settle);
  };
  timer = window.setTimeout(tick, 0);
  return () => { cancelled = true; window.clearTimeout(timer); };
}

const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Song rows of one setlist card whose title is one of `titles` (the Minus One to-do names them). */
export function setlistSongRows(setlistId: string, titles: string[]): HTMLElement[] {
  const card = document.getElementById(`setlist-card-${setlistId}`);
  if (!card) return [];
  const wanted = titles.map(normalize).filter(Boolean);
  const rows = [...card.querySelectorAll<HTMLElement>('[data-setlist-song]')];
  return rows.filter(row => {
    const title = normalize(row.dataset.setlistSong || '');
    return wanted.some(name => name === title);
  });
}
