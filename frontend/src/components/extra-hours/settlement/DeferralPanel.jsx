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
    <section aria-labelledby="deferral-title" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
      <div>
        <h2 id="deferral-title" className="text-xl font-semibold text-gray-900">Add to next installment</h2>
        <p className="mt-1 text-sm text-gray-500">
          {amount} will be added to <strong className="font-semibold text-gray-700">{installmentName}{due}</strong> as an
          outstanding charge. Nothing is charged to your wallet or card, and the approved hours and courses become active as
          soon as you confirm.
        </p>
      </div>
      <Button icon={CalendarClock} onClick={() => { setError(''); setOpen(true); }}>Confirm and add to installment</Button>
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
