// Keep native scrolling in charge until a deliberate, slow adjustment has settled.
export function observeLyricsScroll(
  viewport: HTMLElement,
  sections: () => Iterable<HTMLElement>,
  align: (top: number) => void,
) {
  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  let input: 'touch' | 'wheel' | null = null;
  let touching = false;
  let fast = false;
  let origin = 0;
  let lastTop = 0;
  let lastTime = 0;
  let timer: ReturnType<typeof setTimeout>;

  function cancel() {
    clearTimeout(timer);
    input = null;
    touching = false;
  }
  function begin(kind: 'touch' | 'wheel') {
    cancel();
    input = kind;
    touching = kind === 'touch';
    fast = false;
    origin = lastTop = viewport.scrollTop;
    lastTime = performance.now();
  }
  function settle() {
    clearTimeout(timer);
    if (!input || touching) return;
    timer = setTimeout(() => {
      cancel();
      const top = viewport.scrollTop;
      const travel = Math.abs(top - origin);
      if (fast || travel < 8) return;
      const edge = viewport.getBoundingClientRect().top;
      let nearest = 19;
      let destination = top;
      for (const section of sections()) {
        const offset = section.getBoundingClientRect().top - edge;
        const distance = Math.abs(offset);
        // Avoid pulling the reader back to a heading they just scrolled away from.
        if (distance < nearest && distance < Math.abs(top + offset - origin)) {
          nearest = distance;
          destination = top + offset;
        }
      }
      if (nearest <= 18 && nearest > 0.5) align(destination);
    }, 150);
  }
  viewport.addEventListener('touchstart', event => {
    if (event.touches.length === 1) begin('touch');
    else cancel();
  }, options);
  viewport.addEventListener('touchend', () => { touching = false; settle(); }, options);
  viewport.addEventListener('touchcancel', cancel, options);
  viewport.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return cancel();
    if (input !== 'wheel') begin('wheel');
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    if (Math.abs(event.deltaY * unit) >= 48) fast = true;
    settle();
  }, options);
  viewport.addEventListener('scroll', () => {
    if (!input) return;
    const now = performance.now();
    const top = viewport.scrollTop;
    if (Math.abs(top - lastTop) / Math.max(16, now - lastTime) >= 0.65) fast = true;
    lastTop = top;
    lastTime = now;
    settle();
  }, options);
  viewport.addEventListener('keydown', cancel, options);
  viewport.addEventListener('pointerdown', cancel, options);
  return { cancel, dispose() { cancel(); listeners.abort(); } };
}
