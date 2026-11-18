// Confirmation pop-up, e.g. "Delete CSEN 301?". Stays open on error so the message can be read.
import { useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import Button from './Button';
import Alert from './Alert';
import Dialog from './Dialog';

// Pass `icon` for a non-destructive confirmation (confirmVariant="primary"); it is then drawn in indigo.
export default function ConfirmDialog({
  open, title, children, confirmLabel = 'Confirm', confirmVariant = 'danger', icon: Icon = AlertTriangle,
  loading = false, loadingText = 'Working…', confirmDisabled = false, error, onConfirm, onCancel,
}) {
  const cancelRef = useRef(null);
  const danger = confirmVariant === 'danger';

  return (
    <Dialog
      open={open}
      size="sm"
      busy={loading}
      showClose={false}
      initialFocusRef={cancelRef}
      onClose={onCancel}
      title={<span className="flex items-center gap-3"><Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${danger ? 'text-red-600' : 'text-indigo-600'}`} />{title}</span>}
      footer={<>
        <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={loading}>Cancel</Button>
        <Button variant={confirmVariant} onClick={onConfirm} loading={loading} disabled={confirmDisabled}>{confirmLabel}</Button>
      </>}
    >
      <div className="text-sm leading-relaxed text-gray-700">{children}</div>
      <p role="status" className="sr-only">{loading ? loadingText : ''}</p>
      <Alert>{error}</Alert>
    </Dialog>
  );
}
