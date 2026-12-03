import { useLayoutEffect, useRef, type RefObject } from 'react';

const stack: HTMLElement[] = [];
const isolated = new Set<HTMLElement>();
let observer: MutationObserver | undefined;
const focusable = 'a[href], button, input:not([type="hidden"]), select, textarea, iframe, [contenteditable="true"], [tabindex]';

function isolateBackground() {
  const next = new Set<HTMLElement>();
  for (let node = stack.at(-1); node && node !== document.body; node = node.parentElement ?? undefined) {
    for (const sibling of node.parentElement?.children ?? []) {
      if (sibling !== node && sibling instanceof HTMLElement) next.add(sibling);
    }
  }
  for (const element of isolated) {
    if (!next.has(element)) { element.removeAttribute('inert'); isolated.delete(element); }
  }
  for (const element of next) {
    if (!element.hasAttribute('inert')) { element.setAttribute('inert', ''); isolated.add(element); }
  }
}

function controls(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(focusable)].filter(element =>
    element.tabIndex >= 0 && !element.matches(':disabled') &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    element.getClientRects().length > 0
  );
}

export function isTopModal(root: HTMLElement | null) {
  return !!root && stack.at(-1) === root;
}

export function useModalFocus(ref: RefObject<HTMLElement | null>, open: boolean, onEscape: () => void, initial?: string, onRestore?: (target: HTMLElement) => void) {
  const restoreFocus = useRef(onRestore);
  restoreFocus.current = onRestore;
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    stack.push(root);
    isolateBackground();
    observer ??= new MutationObserver(isolateBackground);
    if (stack.length === 1) observer.observe(document.body, { childList: true, subtree: true });
    const start = (initial && (root.querySelector<HTMLElement>(initial) || root.querySelector<HTMLElement>('button:not(:disabled)'))) || root;
    start.focus({ preventScroll: true });
    const keepFocus = (event: FocusEvent) => {
      if (isTopModal(root) && event.target instanceof Node && !root.contains(event.target)) root.focus({ preventScroll: true });
    };
    const keyboard = (event: KeyboardEvent) => {
      if (!isTopModal(root) || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        escape.current();
      } else if (event.key === 'Tab') {
        const items = controls(root);
        const index = items.indexOf(document.activeElement as HTMLElement);
        if (index < 0 || (event.shiftKey ? index === 0 : index === items.length - 1)) {
          event.preventDefault();
          (items[event.shiftKey ? items.length - 1 : 0] || root).focus({ preventScroll: true });
        }
      }
    };
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      const top = isTopModal(root);
      stack.splice(stack.indexOf(root), 1);
      isolateBackground();
      if (!stack.length) observer?.disconnect();
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('focusin', keepFocus);
      if (top) {
        const parent = stack.at(-1);
        const target = restore?.isConnected && !restore.closest('[inert]') && (!parent || parent.contains(restore)) ? restore : parent;
        if (target && restoreFocus.current) restoreFocus.current(target);
        else target?.focus({ preventScroll: true });
      }
    };
  }, [ref, open, initial]);
}
