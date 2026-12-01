import React, { useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';

export function EditorDialog({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, true, () => ref.current?.querySelector<HTMLButtonElement>('[data-dialog-close]:not(:disabled)')?.click());
  return <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
    className={`${className} [&_[data-dialog-close]]:min-h-11 [&_[data-dialog-close]]:min-w-11`} data-no-swipe>
    {children}
  </div>;
}
