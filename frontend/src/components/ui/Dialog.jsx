// Pop-up for forms: title, scrollable body and a footer for the buttons. Same look as ConfirmDialog.
// Oxford style (UI.md): white panel, 2px corners, thin rules between header/body/footer, serif title; the one
// soft shadow is allowed because an overlay must read as a separate layer.
// Esc and the backdrop close it unless `busy` (a save is running). Wrap body + footer in a <form> by
// passing `onSubmit`, so Enter submits and the footer's submit button works.
// Keyboard: focus moves to the first field on open, Tab stays inside, and focus returns on close.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './RecordTable.css'; // 'Record Inter' font, used by appearance="record"

const SIZES = { md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-3xl', '2xl': 'max-w-5xl' }; // 2xl: wide tables, e.g. slot choices
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// default: the Oxford look described above.
// appearance="record": matches the record pages (e.g. Course offerings) it opens from: same Inter font,
// serif navy title, and a tinted header band with the navy rule underneath, like their table headers.
const LOOKS = {
  default: {
    panel: 'rounded-sm',
    header: 'border-b border-rule px-4 py-4 sm:px-6 sm:py-5',
    title: 'font-serif text-2xl font-semibold leading-tight text-ink',
    description: 'mt-1.5 text-sm text-muted',
  },
  record: {
    panel: 'overflow-hidden rounded-md text-ink [font-family:"Record_Inter",Inter,system-ui,sans-serif]',
    header: 'border-b-2 border-indigo-600 bg-[#f3f4f9] px-4 py-4 sm:px-6',
    title: 'font-serif text-2xl font-semibold leading-tight text-indigo-600',
    description: 'mt-1 text-sm text-muted',
  },
};

export default function Dialog({
  open, title, description, size = 'lg', busy = false, onClose, onSubmit, footer, appearance = 'default', className = '', children,
}) {
  const look = LOOKS[appearance] || LOOKS.default;
  const titleId = useId();
  const panelRef = useRef(null);
  const bodyRef = useRef(null);

  // Runs once per opening (not on every render): focus the first field, give focus back on close.
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const first = bodyRef.current?.querySelector(FOCUSABLE) || panelRef.current?.querySelector(FOCUSABLE);
    first?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
      if (e.key !== 'Tab' || !panelRef.current) return;
      // Keep Tab / Shift+Tab inside the dialog.
      const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) { e.preventDefault(); lastItem.focus(); }
      else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); firstItem.focus(); }
      else if (!panelRef.current.contains(document.activeElement)) { e.preventDefault(); firstItem.focus(); }
    };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [open, busy, onClose]);

  if (!open) return null;
  const close = () => { if (!busy) onClose(); };
  const Body = onSubmit ? 'form' : 'div';
  const bodyProps = onSubmit ? { onSubmit: (e) => { e.preventDefault(); onSubmit(); }, noValidate: true } : {};

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/50 animate-fade-in" onClick={close} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex max-h-[90vh] w-full flex-col bg-white shadow-lg animate-pop-in ${look.panel} ${SIZES[size] || SIZES.lg} ${className}`}
      >
        {/* Without a description the title is centred on the close button instead of sitting at the top. */}
        <div className={`flex justify-between gap-4 ${description ? 'items-start' : 'items-center'} ${look.header}`}>
          <div className="min-w-0">
            <h2 id={titleId} className={look.title}>{title}</h2>
            {description && <p className={look.description}>{description}</p>}
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Close"
            className={`-mr-2 ${description ? '-mt-1' : '-my-1'} inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-canvas hover:text-ink disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600`}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <Body {...bodyProps} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} className="flex-1 space-y-6 overflow-y-auto px-4 py-5 text-ink sm:px-6">{children}</div>
          {footer && (
            <div className="flex flex-col-reverse gap-3 border-t border-rule px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
              {footer}
            </div>
          )}
        </Body>
      </div>
    </div>,
    document.body,
  );
}
