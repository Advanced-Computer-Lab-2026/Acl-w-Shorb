// R91 + R93: pay the approved amount now, from the wallet or by card through Stripe Checkout (test mode).
// The card is entered on Stripe's own page; this app never sees card numbers or CVVs.
import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import { getMyWallet } from '../../../api/walletApi';
import Alert from '../../ui/Alert';
import ConfirmDialog from '../../ui/ConfirmDialog';
import PaymentMethods from '../../ui/PaymentMethods';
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

  useEffect(() => {
    const restoreCheckoutButton = (event) => {
      if (event.persisted) setBusy((current) => current === 'gateway' ? null : current);
    };
    window.addEventListener('pageshow', restoreCheckoutButton);
    return () => window.removeEventListener('pageshow', restoreCheckoutButton);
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
    } catch (requestError) {
      setError(errorMessage(requestError, 'The payment page could not be opened. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="payment-title" className="space-y-5">
      <div>
        <h2 id="payment-title" className="font-serif text-[28px] font-semibold leading-tight text-indigo-600">{isRetry ? 'Retry the payment' : 'Choose a payment method'}</h2>
      </div>

      <PaymentMethods
        walletText={wallet.loading ? 'Loading your balance…' : wallet.error || `Balance: ${formatMoney(wallet.balance, request.currency)}`}
        covers={covers}
        cardAvailable={gateway.configured}
        cardNote={!gateway.loading && !gateway.configured && `Card payments are temporarily unavailable. You can pay from your wallet${request.installment ? ' or add the amount to your next installment' : ''}.`}
        cardLabel={isRetry ? 'Retry by card' : 'Pay by card'}
        busy={busy}
        onWallet={() => { setError(''); setConfirmWallet(true); }}
        onCard={payByCard}
      />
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
