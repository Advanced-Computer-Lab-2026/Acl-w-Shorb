// Confirmation pop-up, e.g. "Delete CSEN 301?". Stays open on error so the message can be read.
import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import Button from './Button';
import Alert from './Alert';

// Pass `icon` for a non-destructive confirmation (confirmVariant="primary"); it is then drawn in navy beside the title.
// Oxford style: serif title with a small inline icon (maroon when destructive), thin rules, square buttons.
export default function ConfirmDialog({
  open, title, children, confirmLabel = 'Confirm', confirmVariant = 'danger', icon: Icon = AlertTriangle, loading = false, confirmDisabled = false, error, onConfirm, onCancel,
}) {
  const titleId = useId();
  const danger = confirmVariant === 'danger';

  // While open: Esc cancels (except while loading) and the page behind can't scroll.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => { if (e.key === 'Escape' && !loading) onCancel(); };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [open, loading, onCancel]);

  if (!open) return null;
  const cancel = () => { if (!loading) onCancel(); };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/50 animate-fade-in" onClick={cancel} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative w-full max-w-md rounded-sm bg-white shadow-lg animate-pop-in">
        <div className="border-b border-rule px-4 py-4 sm:px-6">
          <h2 id={titleId} className="flex items-start gap-2.5 font-serif text-xl font-semibold leading-snug text-ink">
            <Icon aria-hidden="true" className={`mt-1 h-5 w-5 shrink-0 ${danger ? 'text-maroon' : 'text-indigo-600'}`} />
            <span className="min-w-0">{title}</span>
          </h2>
        </div>
        <div className="space-y-4 px-4 py-4 sm:px-6">
          <div className="text-[15px] leading-relaxed text-ink">{children}</div>
          <Alert>{error}</Alert>
        </div>
        <div className="flex flex-col-reverse gap-3 border-t border-rule px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
          <Button variant="secondary" onClick={cancel} disabled={loading} autoFocus>Cancel</Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={loading} disabled={confirmDisabled}>{confirmLabel}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
