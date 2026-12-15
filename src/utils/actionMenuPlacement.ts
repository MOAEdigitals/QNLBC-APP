/**
 * The 3-dots menus (details.ui-actions) used to open inside their card, so a card with rounded,
 * clipped corners (Song Numbers, Choir months) hid the Edit/Delete options (Marius, Dec 15).
 * When one opens, its menu is pinned to the screen next to the dots instead, so no card can clip it:
 * below the dots, or above them when there is no room below. Scrolling or resizing closes it.
 */
const GAP = 4;
const EDGE = 8;

function place(details: HTMLDetailsElement) {
  const menu = details.querySelector<HTMLElement>(':scope > .ui-actions-menu');
  const summary = details.querySelector<HTMLElement>(':scope > summary');
  if (!menu || !summary) return;
  const anchor = summary.getBoundingClientRect();
  Object.assign(menu.style, { position: 'fixed', top: '0px', left: '0px', right: 'auto', bottom: 'auto', zIndex: '80', maxWidth: `calc(100vw - ${EDGE * 2}px)` });
  const { width, height } = menu.getBoundingClientRect();
  const viewHeight = window.visualViewport?.height ?? window.innerHeight;
  const below = anchor.bottom + GAP;
  const top = below + height <= viewHeight - EDGE || anchor.top - GAP - height < EDGE ? below : anchor.top - GAP - height;
  const left = Math.min(Math.max(EDGE, anchor.right - width), window.innerWidth - width - EDGE);
  menu.style.top = `${Math.round(top)}px`;
  menu.style.left = `${Math.round(left)}px`;
}

function reset(details: HTMLDetailsElement) {
  const menu = details.querySelector<HTMLElement>(':scope > .ui-actions-menu');
  if (menu) for (const key of ['position', 'top', 'left', 'right', 'bottom', 'zIndex', 'maxWidth'] as const) menu.style[key] = '';
}

export function installActionMenuPlacement(win: Window = window): () => void {
  const doc = win.document;
  const openMenus = () => [...doc.querySelectorAll<HTMLDetailsElement>('details.ui-actions[open]')];
  const onToggle = (event: Event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('ui-actions')) return;
    if (details.open) place(details); else reset(details);
  };
  const close = (event: Event) => {
    const target = event.target;
    for (const details of openMenus()) {
      // Scrolling inside the menu itself (a long menu) keeps it open.
      if (target instanceof Node && details.contains(target)) continue;
      details.removeAttribute('open');
    }
  };
  doc.addEventListener('toggle', onToggle, true);
  win.addEventListener('scroll', close, true);
  win.addEventListener('resize', close);
  return () => {
    doc.removeEventListener('toggle', onToggle, true);
    win.removeEventListener('scroll', close, true);
    win.removeEventListener('resize', close);
  };
}
