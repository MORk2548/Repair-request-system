'use client';

import { useId, useRef, type ReactNode } from 'react';

// A button that opens its form in a native <dialog>: the browser traps focus, closes on Escape and restores focus.
export function Modal({ label, title, description, children }: { label: string; title: string; description?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = () => ref.current?.close();

  return (
    <>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
        <span aria-hidden="true">+</span> {label}
      </button>
      <dialog
        ref={ref}
        className="modal"
        aria-labelledby={`${id}-title`}
        // a click on the backdrop lands on the dialog itself, not on its content
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <div className="modal-head">
          <div>
            <h2 id={`${id}-title`}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="modal-close" aria-label="ปิด" onClick={close}>
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </dialog>
    </>
  );
}
