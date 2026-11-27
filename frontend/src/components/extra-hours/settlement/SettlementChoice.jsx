// R90: choose to pay now or add the amount to the next installment. Saving the choice settles nothing;
// the request stays unsettled until a payment succeeds (R91) or the deferral is confirmed (R92).
import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import Button from '../../ui/Button';
import Alert from '../../ui/Alert';
import { EXTRA_HOURS_SETTLEMENT_OPTIONS } from '../../../constants/student';
import errorMessage from '../../../utils/errorMessage';
import { formatMoney } from '../../../utils/extraHoursSettlement';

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

export default function SettlementChoice({ request, isRetry, onSaved, onBack }) {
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
    <section aria-labelledby="settlement-choice-title" className="space-y-5">
      <div>
        <h2 id="settlement-choice-title" className="font-serif text-[28px] font-semibold leading-tight text-indigo-600">
          When would you like to pay?
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {!canDefer
            ? 'No university installment is configured for this term. You can still pay now.'
            : isRetry
            ? 'Your last payment did not go through. You can keep paying now, or switch to your next installment.'
            : 'Pay now or add the charge to your next university installment.'}
        </p>
      </div>
      <form onSubmit={save} className="space-y-4">
        <fieldset>
          <legend className="sr-only">Settlement option</legend>
          <div className="grid gap-3">
            {CHOICES.map((choice) => (
              <label
                key={choice.value}
                className={`cursor-pointer rounded-sm border p-4 transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
                  option === choice.value ? 'border-indigo-600 bg-[#f6f8fc] ring-1 ring-inset ring-indigo-600' : 'border-[#c9d3e2] bg-white hover:bg-canvas'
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
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-indigo-600">
                      {choice.title}{saved === choice.value ? ' (current choice)' : ''}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-gray-600">{choice.description}</span>
                    {choice.value === EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW && (
                      <span className="mt-1 block text-xs text-muted sm:hidden">{formatMoney(request.totalCost, request.currency)} due now</span>
                    )}
                  </span>
                  {choice.value === EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW && (
                    <span className="hidden shrink-0 text-right text-sm font-semibold text-ink sm:block">
                      {formatMoney(request.totalCost, request.currency)}<span className="block text-xs font-normal text-muted">Due now</span>
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Alert>{error}</Alert>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4">
          {onBack && <Button variant="secondary" icon={ArrowLeft} disabled={saving} onClick={onBack}>Back</Button>}
          {saved && option === saved && !onBack && (canDefer || saved === EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW) && <p className="text-sm text-gray-500">Continue below to complete this option.</p>}
          <div className="ml-auto">
            <Button type="submit" loading={saving} loadingText="Saving choice" disabled={!option || option === saved || (!canDefer && option === EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER)}>
              {saved ? 'Save new choice' : 'Continue'}<ArrowRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
