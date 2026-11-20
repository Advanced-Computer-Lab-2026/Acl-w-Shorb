// Confirmation pop-up, e.g. "Delete CSEN 301?". Stays open on error so the message can be read.
import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import Button from './Button';
import Alert from './Alert';

// Pass `icon` for a non-destructive confirmation (confirmVariant="primary"); it is then drawn in indigo.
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
      <div className="absolute inset-0 bg-gray-900/50 animate-fade-in" onClick={cancel} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative w-full max-w-md bg-white rounded-2xl shadow-xl p-6 space-y-4 animate-pop-in">
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center ${danger ? 'bg-red-50' : 'bg-indigo-50'}`}>
            <Icon className={`w-6 h-6 ${danger ? 'text-red-600' : 'text-indigo-600'}`} />
          </div>
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-gray-900">{title}</h2>
            <div className="mt-1 text-sm text-gray-500">{children}</div>
          </div>
        </div>
        <Alert>{error}</Alert>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={cancel} disabled={loading} autoFocus>Cancel</Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={loading} disabled={confirmDisabled}>{confirmLabel}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
