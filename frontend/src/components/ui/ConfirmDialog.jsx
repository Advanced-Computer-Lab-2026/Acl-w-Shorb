// Confirmation pop-up, e.g. "Delete CSEN 301?". Stays open on error so the message can be read.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import Button from './Button';
import Alert from './Alert';
import { primaryButtonClass, textLinkClass } from './oxford';

// Pass `icon` for a non-destructive confirmation (confirmVariant="primary"); it is then drawn in indigo.
export default function ConfirmDialog({
  open, title, children, confirmLabel = 'Confirm', confirmVariant = 'danger', icon: Icon = AlertTriangle, loading = false, confirmDisabled = false, error, onConfirm, onCancel, compact = false,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panel = useRef(null);
  const cancelButton = useRef(null);
  const danger = confirmVariant === 'danger';

  useEffect(() => {
    if (!open || !compact) return undefined;
    const trigger = document.activeElement;
    cancelButton.current?.focus();
    return () => { if (trigger?.isConnected) trigger.focus(); };
  }, [open, compact]);

  // While open: Esc cancels (except while loading) and the page behind can't scroll.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) onCancel();
      if (!compact || e.key !== 'Tab') return;
      const buttons = panel.current?.querySelectorAll('button:not(:disabled)');
      if (!buttons?.length) { e.preventDefault(); return; }
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!panel.current.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [open, loading, onCancel, compact]);

  if (!open) return null;
  const cancel = () => { if (!loading) onCancel(); };
  const compactConfirmClass = danger
    ? primaryButtonClass.replace('bg-indigo-600', 'bg-maroon').replace('hover:bg-indigo-700', 'hover:bg-[#76202a]')
    : primaryButtonClass;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-900/50 animate-fade-in" onClick={cancel} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={compact && children ? descriptionId : undefined}
        className={`relative w-full max-w-md bg-white p-6 ${compact ? 'space-y-4 rounded-sm border border-rule shadow-md' : 'space-y-4 rounded-2xl shadow-xl animate-pop-in'}`}
      >
        <div className="flex items-start gap-4">
          {!compact && (
            <div className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center ${danger ? 'bg-red-50' : 'bg-indigo-50'}`}>
              <Icon className={`w-6 h-6 ${danger ? 'text-red-600' : 'text-indigo-600'}`} />
            </div>
          )}
          <div>
            <h2 id={titleId} className={compact ? 'font-serif text-2xl font-semibold leading-tight text-ink' : 'text-lg font-semibold text-gray-900'}>{title}</h2>
            <div id={descriptionId} className={compact ? 'mt-2 text-sm text-muted' : 'mt-1 text-sm text-gray-500'}>{children}</div>
          </div>
        </div>
        <Alert>{error}</Alert>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {compact ? (
            <>
              <button ref={cancelButton} type="button" onClick={cancel} disabled={loading} className={textLinkClass}>Cancel</button>
              <button type="button" onClick={onConfirm} disabled={loading || confirmDisabled} className={compactConfirmClass}>{loading ? 'Deleting…' : confirmLabel}</button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={cancel} disabled={loading} autoFocus>Cancel</Button>
              <Button variant={confirmVariant} onClick={onConfirm} loading={loading} disabled={confirmDisabled}>{confirmLabel}</Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
