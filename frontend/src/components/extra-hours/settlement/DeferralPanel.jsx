// R92: confirm that the approved amount is added to the next university installment.
// Nothing is charged to the wallet or the gateway; the courses activate immediately.
import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import Button from '../../ui/Button';
import ConfirmDialog from '../../ui/ConfirmDialog';
import errorMessage from '../../../utils/errorMessage';
import { formatDate, formatMoney } from '../../../utils/extraHoursSettlement';

export default function DeferralPanel({ request, onConfirmed }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const amount = formatMoney(request.totalCost, request.currency);
  // R92: name the installment and its due date before the student confirms.
  const installmentName = request.installment?.label || 'your next university installment';
  const due = request.installment?.dueDate ? `, due ${formatDate(request.installment.dueDate)}` : '';

  async function confirm() {
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.confirmDeferral(request.id);
      setOpen(false);
      onConfirmed(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The installment confirmation could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="deferral-title" className="space-y-4">
      <div>
        <h2 id="deferral-title" className="font-serif text-[28px] font-semibold leading-tight text-indigo-600">Confirm next installment</h2>
        <p className="mt-1 text-sm text-muted">The approved courses become active after you confirm.</p>
      </div>
      <dl className="divide-y divide-rule border-y border-rule text-sm">
        <div className="flex justify-between gap-4 py-3"><dt className="text-muted">Installment</dt><dd className="text-right font-semibold text-ink">{installmentName}</dd></div>
        {request.installment?.dueDate && <div className="flex justify-between gap-4 py-3"><dt className="text-muted">Due date</dt><dd className="text-right font-semibold text-ink">{formatDate(request.installment.dueDate)}</dd></div>}
        <div className="flex justify-between gap-4 py-3"><dt className="text-muted">Amount added</dt><dd className="text-right font-semibold tabular-nums text-ink">{amount}</dd></div>
      </dl>
      <div className="flex justify-end">
        <Button icon={CalendarClock} onClick={() => { setError(''); setOpen(true); }}>Confirm and add to installment</Button>
      </div>
      <ConfirmDialog
        open={open}
        title="Add this amount to your next installment?"
        confirmLabel="Confirm"
        confirmVariant="primary"
        icon={CalendarClock}
        loading={saving}
        error={error}
        onConfirm={confirm}
        onCancel={() => { setOpen(false); setError(''); }}
      >
        {amount} will be due with {installmentName}{due}. After confirming you cannot pay it now instead.
      </ConfirmDialog>
    </section>
  );
}
