// R91 + R93: pay the approved amount now, from the wallet or by card through Stripe Checkout (test mode).
// The card is entered on Stripe's own page; this app never sees card numbers or CVVs.
import { useEffect, useState } from 'react';
import { CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import { getMyWallet } from '../../../api/walletApi';
import Button from '../../ui/Button';
import Alert from '../../ui/Alert';
import ConfirmDialog from '../../ui/ConfirmDialog';
import errorMessage from '../../../utils/errorMessage';
import { formatMoney, walletCovers } from '../../../utils/extraHoursSettlement';

export default function PaymentPanel({ request, isRetry, onResult }) {
  const [wallet, setWallet] = useState({ loading: true, balance: null, error: '' });
  const [gateway, setGateway] = useState({ loading: true, configured: false });
  const [confirmWallet, setConfirmWallet] = useState(false);
  const [busy, setBusy] = useState(null); // 'wallet' | 'gateway'
  const [error, setError] = useState('');
  const amount = formatMoney(request.totalCost, request.currency);

  useEffect(() => {
    let active = true;
    getMyWallet()
      .then((data) => { if (active) setWallet({ loading: false, balance: data.balance, error: '' }); })
      .catch((requestError) => {
        if (active) setWallet({ loading: false, balance: null, error: errorMessage(requestError, 'Your wallet balance could not be loaded.') });
      });
    extraHoursApi.paymentGateway()
      .then((data) => { if (active) setGateway({ loading: false, configured: Boolean(data.configured) }); })
      .catch(() => { if (active) setGateway({ loading: false, configured: false }); });
    return () => { active = false; };
  }, []);

  const covers = walletCovers(wallet.balance, request.totalCost);

  async function payFromWallet() {
    setBusy('wallet');
    setError('');
    try {
      const result = await extraHoursApi.pay(request.id, 'wallet');
      setConfirmWallet(false);
      onResult(result.payment);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The payment could not be completed. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  async function payByCard() {
    setBusy('gateway');
    setError('');
    try {
      const result = await extraHoursApi.pay(request.id, 'gateway');
      if (result.payment?.checkoutUrl) {
        // Leave the app for Stripe's payment page; Stripe sends the student back to this request.
        window.location.assign(result.payment.checkoutUrl);
        return;
      }
      // An earlier, unfinished card payment turned out to be paid: nothing new to pay.
      onResult(result.payment);
      setBusy(null);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The payment page could not be opened. Please try again.'));
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="payment-title" className="space-y-5">
      <div>
        <h2 id="payment-title" className="font-serif text-[28px] font-semibold leading-tight text-indigo-600">{isRetry ? 'Retry the payment' : 'Choose a payment method'}</h2>
        <p className="mt-1 text-sm text-gray-500">
          Pay the full {amount} with one method. The approved hours and courses activate only after the payment succeeds.
        </p>
      </div>

      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-[#c9d3e2] p-4">
          <div>
            <p className="flex items-center gap-2 font-semibold text-indigo-600"><Wallet aria-hidden="true" className="h-5 w-5" />University wallet</p>
            <p className="mt-1 text-sm text-gray-600" aria-live="polite">
              {wallet.loading ? 'Loading your balance…' : wallet.error ? wallet.error : `Balance: ${formatMoney(wallet.balance, request.currency)}`}
            </p>
            {!wallet.loading && !wallet.error && !covers && (
              <p className="mt-1 text-sm text-amber-800">Your balance does not cover the full amount. Split payments are not possible.</p>
            )}
          </div>
          <Button icon={Wallet} disabled={!covers || Boolean(busy)} onClick={() => { setError(''); setConfirmWallet(true); }}>
            Pay from wallet
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-[#c9d3e2] p-4">
          <div>
            <p className="flex items-center gap-2 font-semibold text-indigo-600"><CreditCard aria-hidden="true" className="h-5 w-5" />Credit or debit card</p>
            <p className="mt-1 text-sm text-gray-600">
              You will pay on Stripe&apos;s secure payment page and come back here when you finish.
            </p>
            {!gateway.loading && !gateway.configured && (
              <p className="mt-1 text-sm text-amber-800">Card payments are temporarily unavailable. You can pay from your wallet{request.installment ? ' or add the amount to your next installment' : ''}.</p>
            )}
          </div>
          <Button
            variant="secondary"
            icon={CreditCard}
            disabled={!gateway.configured || Boolean(busy)}
            loading={busy === 'gateway'}
            loadingText="Opening Stripe…"
            onClick={payByCard}
          >
            {isRetry ? 'Retry by card' : 'Pay by card'}
          </Button>
        </div>
      </div>
      <p className="flex items-start gap-2 text-xs text-gray-500">
        <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        Card details are entered only on Stripe&apos;s page. This system keeps Stripe&apos;s payment reference, never card numbers or CVVs.
      </p>
      {!confirmWallet && <Alert>{error}</Alert>}

      <ConfirmDialog
        open={confirmWallet}
        title="Pay from your wallet?"
        confirmLabel={`Pay ${amount}`}
        confirmVariant="primary"
        icon={Wallet}
        loading={busy === 'wallet'}
        error={error}
        onConfirm={payFromWallet}
        onCancel={() => { setConfirmWallet(false); setError(''); }}
      >
        {amount} will be taken from your wallet balance of {formatMoney(wallet.balance, request.currency)}, and the approved courses will become active.
      </ConfirmDialog>
    </section>
  );
}
