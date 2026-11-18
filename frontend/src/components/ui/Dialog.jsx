// Pop-up for forms: title, scrollable body and a footer for the buttons. Same look as ConfirmDialog.
// Esc and the backdrop close it unless `busy` (a save is running). Wrap body + footer in a <form> by
// passing `onSubmit`, so Enter submits and the footer's submit button works.
// Keyboard: focus moves to the first field on open, Tab stays inside, and focus returns on close.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZES = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-3xl' };
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const openPanels = [];
let restoreBackground;

export default function Dialog({
  open, title, description, size = 'lg', busy = false, initialFocusRef, showClose = true,
  onClose, onSubmit, footer, children,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const opener = document.activeElement;
    const first = initialFocusRef?.current || bodyRef.current?.querySelector(FOCUSABLE) || panel.querySelector(FOCUSABLE);
    (first || panel).focus();
    if (!openPanels.length) {
      const root = document.getElementById('root');
      const wasInert = root?.inert;
      const { overflow } = document.body.style;
      if (root) root.inert = true;
      document.body.style.overflow = 'hidden';
      restoreBackground = () => {
        if (root) root.inert = wasInert;
        document.body.style.overflow = overflow;
      };
    }
    openPanels.push(panel);
    return () => {
      const wasTopmost = openPanels.at(-1) === panel;
      openPanels.splice(openPanels.indexOf(panel), 1);
      if (!openPanels.length) restoreBackground();
      if (wasTopmost && opener?.isConnected) opener.focus();
    };
  }, [open, initialFocusRef]);

  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const focused = document.activeElement;
    if (busy && openPanels.at(-1) === panel && (!panel.contains(focused) || focused.matches(':disabled'))) panel.focus();
    const onKeyDown = (e) => {
      if (openPanels.at(-1) !== panel) return;
      if (e.key === 'Escape' && !busy) onClose();
      if (e.key !== 'Tab') return;
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); panel.focus(); return; }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const focused = document.activeElement;
      if (!items.includes(focused) || (e.shiftKey ? focused === firstItem : focused === lastItem)) {
        e.preventDefault();
        (e.shiftKey ? lastItem : firstItem).focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;
  const close = () => { if (!busy) onClose(); };
  const Body = onSubmit ? 'form' : 'div';
  const bodyProps = onSubmit ? { onSubmit: (e) => { e.preventDefault(); onSubmit(); }, noValidate: true } : {};

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-900/50 animate-fade-in" onClick={close} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`relative flex max-h-[90dvh] w-full flex-col rounded-2xl bg-white shadow-xl animate-pop-in motion-reduce:animate-none ${SIZES[size]}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-gray-900">{title}</h2>
            {description && <p id={descriptionId} className="mt-1 text-sm text-gray-500">{description}</p>}
          </div>
          {showClose && <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Close"
            className="-mr-2 -mt-1 rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-5 w-5" />
          </button>}
        </div>
        <Body {...bodyProps} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex flex-col-reverse gap-3 border-t border-gray-100 px-6 py-4 sm:flex-row sm:justify-end">
              {footer}
            </div>
          )}
        </Body>
      </div>
    </div>,
    document.body,
  );
}
