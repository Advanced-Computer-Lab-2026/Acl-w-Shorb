// R91 + R93: pay the approved amount now, from the wallet or through the sandbox payment gateway.
// The gateway is simulated: the student picks its answer. No card details are asked for or sent.
import { useEffect, useState } from 'react';
import { CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { extraHoursApi } from '../../../api/extraHoursApi';
import { getMyWallet } from '../../../api/walletApi';
import Button from '../../ui/Button';
import Alert from '../../ui/Alert';
import Dialog from '../../ui/Dialog';
import ConfirmDialog from '../../ui/ConfirmDialog';
import errorMessage from '../../../utils/errorMessage';
import { formatMoney, walletCovers } from '../../../utils/extraHoursSettlement';

function SandboxGatewayDialog({ open, amount, busy, error, onOutcome, onClose }) {
  return (
    <Dialog
      open={open}
      busy={Boolean(busy)}
      onClose={onClose}
      size="md"
      title="Sandbox payment gateway"
      description="A test gateway: no real money moves and no card details are collected."
      footer={(
        <>
          <Button variant="secondary" disabled={Boolean(busy)} loading={busy === 'cancelled'} loadingText="Cancelling" onClick={() => onOutcome('cancelled')}>
            Cancel payment
          </Button>
          <Button variant="secondary" disabled={Boolean(busy)} loading={busy === 'failed'} loadingText="Declining" onClick={() => onOutcome('failed')}>
            Decline payment
          </Button>
          <Button disabled={Boolean(busy)} loading={busy === 'success'} loadingText="Paying" onClick={() => onOutcome('success')}>
            Approve payment
          </Button>
        </>
      )}
    >
      <div className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 px-4 py-4">
        <span className="text-sm text-gray-600">Amount to pay</span>
        <span className="text-xl font-semibold tabular-nums text-gray-900">{amount}</span>
      </div>
      <p className="flex items-start gap-2 text-sm text-gray-600">
        <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        The scheduling system only keeps the gateway&apos;s transaction reference, never card numbers, CVVs or passwords.
      </p>
      <Alert>{error}</Alert>
    </Dialog>
  );
}

export default function PaymentPanel({ request, isRetry, onResult }) {
  const [wallet, setWallet] = useState({ loading: true, balance: null, error: '' });
  const [walletReload, setWalletReload] = useState(0);
  const [confirmWallet, setConfirmWallet] = useState(false);
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [busy, setBusy] = useState(null); // 'wallet' | gateway outcome
  const [error, setError] = useState('');
  const amount = formatMoney(request.totalCost, request.currency);

  useEffect(() => {
    let active = true;
    getMyWallet()
      .then((data) => { if (active) setWallet({ loading: false, balance: data.balance, error: '' }); })
      .catch((requestError) => {
        if (active) setWallet({ loading: false, balance: null, error: errorMessage(requestError, 'Your wallet balance could not be loaded.') });
      });
    return () => { active = false; };
  }, [walletReload]);

  const covers = walletCovers(wallet.balance, request.totalCost);

  async function pay(method, gatewayOutcome) {
    setBusy(method === 'wallet' ? 'wallet' : gatewayOutcome);
    setError('');
    try {
      const result = await extraHoursApi.pay(request.id, method, method === 'gateway' ? gatewayOutcome : undefined);
      setConfirmWallet(false);
      setGatewayOpen(false);
      if (method === 'wallet') setWalletReload((n) => n + 1);
      onResult(result.payment);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The payment could not be completed. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="payment-title" className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6">
      <div>
        <h2 id="payment-title" className="text-xl font-semibold text-gray-900">{isRetry ? 'Retry the payment' : 'Pay now'}</h2>
        <p className="mt-1 text-sm text-gray-500">
          Pay the full {amount} with one method. The approved hours and courses activate only after the payment succeeds.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-gray-200 p-4">
          <div>
            <p className="flex items-center gap-2 font-semibold text-gray-900"><Wallet aria-hidden="true" className="h-5 w-5 text-indigo-600" />Wallet</p>
            <p className="mt-1 text-sm text-gray-600" aria-live="polite">
              {wallet.loading ? 'Loading your balance…' : wallet.error ? wallet.error : `Balance: ${formatMoney(wallet.balance, request.currency)}`}
            </p>
            {!wallet.loading && !wallet.error && !covers && (
              <p className="mt-1 text-sm text-amber-800">Your balance does not cover the full amount. Split payments are not possible.</p>
            )}
          </div>
          <Button
            icon={Wallet}
            disabled={!covers || Boolean(busy)}
            onClick={() => { setError(''); setConfirmWallet(true); }}
          >
            Pay from wallet
          </Button>
        </div>
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-gray-200 p-4">
          <div>
            <p className="flex items-center gap-2 font-semibold text-gray-900"><CreditCard aria-hidden="true" className="h-5 w-5 text-indigo-600" />Payment gateway</p>
            <p className="mt-1 text-sm text-gray-600">Sandbox gateway for testing. You choose whether it approves, declines or cancels.</p>
          </div>
          <Button variant="secondary" icon={CreditCard} disabled={Boolean(busy)} onClick={() => { setError(''); setGatewayOpen(true); }}>
            {isRetry ? 'Retry with gateway' : 'Pay with gateway'}
          </Button>
        </div>
      </div>
      {!gatewayOpen && !confirmWallet && <Alert>{error}</Alert>}

      <ConfirmDialog
        open={confirmWallet}
        title="Pay from your wallet?"
        confirmLabel={`Pay ${amount}`}
        confirmVariant="primary"
        icon={Wallet}
        loading={busy === 'wallet'}
        error={error}
        onConfirm={() => pay('wallet')}
        onCancel={() => { setConfirmWallet(false); setError(''); }}
      >
        {amount} will be taken from your wallet balance of {formatMoney(wallet.balance, request.currency)}, and the approved courses will become active.
      </ConfirmDialog>
      <SandboxGatewayDialog
        open={gatewayOpen}
        amount={amount}
        busy={busy}
        error={error}
        onOutcome={(outcome) => pay('gateway', outcome)}
        onClose={() => { setGatewayOpen(false); setError(''); }}
      />
    </section>
  );
}
