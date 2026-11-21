import { useEffect, useState } from 'react';
import { extraHoursApi } from '../../api/extraHoursApi';
import Button from '../ui/Button';
import { money } from '../../constants/extraHours';
import {
  EXTRA_HOURS_FINANCIAL_STATUS_LABELS,
  EXTRA_HOURS_PAYMENT_METHODS,
  EXTRA_HOURS_RECORD_STATUS,
  EXTRA_HOURS_SETTLEMENT_OPTIONS,
  EXTRA_HOURS_SETTLEMENT_OPTION_LABELS,
  EXTRA_HOURS_SETTLEMENT_STATUS,
} from '../../constants/student';
import errorMessage from '../../utils/errorMessage';

function financialStatus(value) {
  return EXTRA_HOURS_FINANCIAL_STATUS_LABELS[value] || value;
}

export function SettlementHistory({ request }) {
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const [document, setDocument] = useState(null);

  useEffect(() => {
    let active = true;
    extraHoursApi.financialHistory(request.id)
      .then((data) => { if (active) setRecords(data); })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Settlement history could not be loaded.')); });
    return () => { active = false; };
  }, [request.id, request.settlement?.status]);

  async function showDocument(record) {
    try {
      setDocument(await extraHoursApi.settlementDocument(request.id, record.id));
    } catch (requestError) {
      setError(errorMessage(requestError, 'The settlement document could not be loaded.'));
    }
  }

  async function downloadDocument(record) {
    try {
      const data = await extraHoursApi.settlementDocument(request.id, record.id, true);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = `${data.type}-${record.reference}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The settlement document could not be downloaded.'));
    }
  }

  return (
    <section aria-labelledby="settlement-history-title" className="space-y-3 border-t border-gray-200 pt-4">
      <div>
        <h2 id="settlement-history-title" className="text-xl font-semibold text-gray-900">Payment and deferred-charge history</h2>
        <p className="mt-1 text-gray-600">Every attempt is kept here, including failed and cancelled gateway attempts.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!records.length ? (
        <p className="text-sm text-gray-600">No settlement records yet.</p>
      ) : (
        <ul className="divide-y divide-gray-200">
          {records.map((record) => (
            <li key={record.id} className="space-y-3 py-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-gray-900">
                    {record.kind === 'deferred_charge' ? 'Deferred charge' : 'Payment attempt'} {record.attempt ? `· Attempt ${record.attempt}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-gray-600">{record.method || '—'} · {record.reference}</p>
                </div>
                <p className="font-semibold tabular-nums text-gray-900">{money(record.amount, record.currency)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
                <span>Status: <strong className="text-gray-900">{financialStatus(record.status)}</strong></span>
                <span>Settlement option: <strong className="text-gray-900">
                  {EXTRA_HOURS_SETTLEMENT_OPTION_LABELS[record.option] || 'Not recorded'}
                </strong></span>
                {record.transactionReference && <span>Transaction: {record.transactionReference}</span>}
              </div>
              {[EXTRA_HOURS_RECORD_STATUS.SUCCEEDED, EXTRA_HOURS_RECORD_STATUS.OUTSTANDING].includes(record.status) && (
                <div className="flex flex-wrap gap-3">
                  <Button type="button" size="sm" variant="secondary" onClick={() => showDocument(record)}>View document</Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => downloadDocument(record)}>Download document</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {document && (
        <div role="dialog" aria-labelledby="settlement-document-title" className="space-y-3 border-t border-gray-200 pt-4">
          <h3 id="settlement-document-title" className="font-semibold text-gray-900">{document.title}</h3>
          <p className="text-sm text-gray-700">Reference: {document.reference}</p>
          <p className="text-sm text-gray-700">Amount: {money(document.amount, document.currency)}</p>
          {document.paymentMethod && <p className="text-sm text-gray-700">Payment method: {document.paymentMethod}</p>}
          {document.transactionReference && <p className="text-sm text-gray-700">Transaction reference: {document.transactionReference}</p>}
          {document.installment?.label && <p className="text-sm text-gray-700">Installment: {document.installment.label}</p>}
          <Button type="button" variant="secondary" onClick={() => setDocument(null)}>Close document</Button>
        </div>
      )}
    </section>
  );
}

function SettlementChoice({ request, onSaved }) {
  const currentOption = request.settlement?.option;
  const [option, setOption] = useState(currentOption || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (request.settlement?.status !== EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE) return null;

  async function saveChoice(event) {
    event.preventDefault();
    if (!option || option === currentOption || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.chooseSettlement(request.id, option);
      onSaved(result.settlement);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Your payment choice could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={saveChoice} className="space-y-2 border-t border-gray-200 pt-4">
      <fieldset disabled={saving} className="divide-y divide-gray-200">
        <legend className="mb-1 text-base font-semibold text-gray-900">Payment option</legend>
        {[
          [EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW, 'Pay now'],
          [EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER, 'Add to next installment'],
        ].map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-2 py-2 text-sm font-medium text-gray-900">
            <input type="radio" name="settlement-option" value={value} checked={option === value}
              onChange={() => setOption(value)} className="h-4 w-4 accent-indigo-600" />
            {label}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button type="submit" size="sm" fullWidth disabled={!option || option === currentOption} loading={saving} loadingText="Saving choice">
        Save payment choice
      </Button>
    </form>
  );
}

function DeferredConfirmation({ request, onConfirmed }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (
    request.settlement?.option !== EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER
    || request.settlement?.status !== EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE
  ) return null;

  async function confirm() {
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.confirmDeferral(request.id);
      onConfirmed(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The installment confirmation could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="deferred-confirmation-title" className="space-y-3 border-t border-gray-200 pt-4">
      <div>
        <h2 id="deferred-confirmation-title" className="text-base font-semibold text-gray-900">Confirm next installment</h2>
        <p className="mt-1 text-gray-600">Confirm that {money(request.totalCost, request.currency)} should be added to your next university installment.</p>
      </div>
      <Button type="button" size="sm" fullWidth onClick={confirm} loading={saving} loadingText="Saving confirmation">Confirm and add to installment</Button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}

function PaymentActions({ request, onPaid }) {
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  if (
    request.settlement?.option !== EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW
    || ![
      EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
      EXTRA_HOURS_SETTLEMENT_STATUS.FAILED,
      EXTRA_HOURS_SETTLEMENT_STATUS.CANCELLED,
    ].includes(request.settlement?.status)
  ) return null;

  async function pay(method) {
    setSaving(method);
    setError('');
    try {
      const result = await extraHoursApi.pay(request.id, method);
      onPaid(result.payment);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Payment could not be completed. Please try again.'));
    } finally {
      setSaving('');
    }
  }

  return (
    <section aria-labelledby="payment-title" className="space-y-3 border-t border-gray-200 pt-4">
      <div>
        <h2 id="payment-title" className="text-base font-semibold text-gray-900">Pay approved amount</h2>
        <p className="mt-1 text-sm text-gray-600">
          {request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE
            ? 'Choose one payment method. The approved courses activate only after payment succeeds.'
            : 'The previous gateway attempt did not complete. Try the sandbox gateway again.'}
        </p>
      </div>
      <div className="grid gap-2">
        {request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE && <Button
          type="button"
          size="sm"
          fullWidth
          onClick={() => pay(EXTRA_HOURS_PAYMENT_METHODS.WALLET)}
          loading={saving === EXTRA_HOURS_PAYMENT_METHODS.WALLET}
          loadingText="Paying from wallet"
          disabled={Boolean(saving)}
        >
          Pay from wallet
        </Button>}
        <Button
          type="button"
          size="sm"
          fullWidth
          variant={request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE ? 'secondary' : 'primary'}
          onClick={() => pay(EXTRA_HOURS_PAYMENT_METHODS.GATEWAY)}
          loading={saving === EXTRA_HOURS_PAYMENT_METHODS.GATEWAY}
          loadingText="Opening sandbox gateway"
          disabled={Boolean(saving)}
        >
          {request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE ? 'Pay with sandbox gateway' : 'Retry sandbox payment'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}

export default function StudentSettlement({ request, onSettlementChange }) {
  const [payment, setPayment] = useState(null);
  return <>
      <SettlementChoice
        request={request}
        onSaved={(settlement) => onSettlementChange(settlement)}
      />
      <DeferredConfirmation
        request={request}
        onConfirmed={(result) => onSettlementChange(result.settlement)}
      />
      <PaymentActions
        request={request}
        onPaid={(result) => {
          setPayment(result);
          onSettlementChange(result);
        }}
      />
      {payment && payment.status === EXTRA_HOURS_SETTLEMENT_STATUS.PAID && (
        <section role="status" className="space-y-2 border-t border-gray-200 pt-4">
          <h2 className="text-xl font-semibold text-gray-900">Payment completed</h2>
          <p className="text-gray-600">
            Your approved courses are now active. Payment reference: <span className="font-medium text-gray-900">{payment.reference}</span>.
          </p>
        </section>
      )}
  </>;
}
