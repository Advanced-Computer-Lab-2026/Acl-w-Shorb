// R90: choose to pay now or add the amount to the next installment. Saving the choice settles nothing;
// the request stays unsettled until a payment succeeds (R91) or the deferral is confirmed (R92).
import { useState } from 'react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import Button from '../../ui/Button';
import Alert from '../../ui/Alert';
import { EXTRA_HOURS_SETTLEMENT_OPTIONS } from '../../../constants/student';
import errorMessage from '../../../utils/errorMessage';

const CHOICES = [
  {
    value: EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW,
    title: 'Pay now',
    description: 'Pay the full amount from your wallet or by card. The courses activate after a successful payment.',
  },
  {
    value: EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER,
    title: 'Add to next installment',
    description: 'Add the amount to your next university installment. The courses activate as soon as you confirm.',
  },
];

export default function SettlementChoice({ request, isRetry, onSaved }) {
  const saved = request.settlement?.option || '';
  const canDefer = Boolean(request.installment);
  const [option, setOption] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (!option) return;
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.chooseSettlement(request.id, option);
      onSaved(result.settlement);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Your choice could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="settlement-choice-title" className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6">
      <div>
        <h2 id="settlement-choice-title" className="text-xl font-semibold text-gray-900">
          {saved ? 'How you will settle' : 'Choose how to settle'}
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {!canDefer
            ? 'No university installment is configured for this term. You can still pay now.'
            : isRetry
            ? 'Your last payment did not go through. You can keep paying now, or switch to your next installment.'
            : 'You can change this choice until a payment succeeds or the installment is confirmed.'}
        </p>
      </div>
      <form onSubmit={save} className="space-y-4">
        <fieldset>
          <legend className="sr-only">Settlement option</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {CHOICES.map((choice) => (
              <label
                key={choice.value}
                className={`cursor-pointer rounded-xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 ${
                  option === choice.value ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <span className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="settlement-option"
                    value={choice.value}
                    disabled={!canDefer && choice.value === EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER}
                    checked={option === choice.value}
                    onChange={(event) => setOption(event.target.value)}
                    className="mt-1 h-4 w-4 accent-indigo-600"
                  />
                  <span>
                    <span className="block font-semibold text-gray-900">
                      {choice.title}{saved === choice.value ? ' (current choice)' : ''}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-gray-600">{choice.description}</span>
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Alert>{error}</Alert>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" loading={saving} loadingText="Saving choice" disabled={!option || option === saved || (!canDefer && option === EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER)}>
            {saved ? 'Change choice' : 'Save choice'}
          </Button>
          {saved && option === saved && (canDefer || saved === EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW) && <p className="text-sm text-gray-500">Continue below to complete this option.</p>}
        </div>
      </form>
    </section>
  );
}
