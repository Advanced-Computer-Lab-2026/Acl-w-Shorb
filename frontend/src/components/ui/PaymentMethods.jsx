// The two ways to pay, side by side: the university wallet (with its balance) and a card through Stripe Checkout.
// Shared by the extra-hours settlement (PaymentPanel) and summer courses. It only shows the choices: the page makes
// the payment and keeps its errors.
//   walletText: the balance (or why it is missing); covers: it is enough for this payment
//   cardNote: shown when card payments are unavailable
//   busy: 'wallet' | 'gateway' while one of them is being paid
import { CreditCard, Wallet } from 'lucide-react';
import Button from './Button';

const tile = 'flex flex-col items-start justify-between gap-4 rounded-sm border border-[#c9d3e2] p-4';
const heading = 'flex items-center gap-2 font-semibold text-indigo-600';

export default function PaymentMethods({ walletText, covers, cardNote, cardAvailable, cardLabel = 'Pay by card', busy, onWallet, onCard }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className={tile}>
        <div>
          <p className={heading}><Wallet aria-hidden="true" className="h-5 w-5" />University wallet</p>
          <p className="mt-1 text-sm text-gray-600" aria-live="polite">{walletText}</p>
        </div>
        <Button icon={Wallet} disabled={!covers || Boolean(busy)} loading={busy === 'wallet'} loadingText="Paying…" onClick={onWallet}>Pay from wallet</Button>
      </div>

      <div className={tile}>
        <div>
          <p className={heading}><CreditCard aria-hidden="true" className="h-5 w-5" />Credit or debit card</p>
          <p className="mt-1 text-sm font-bold tracking-tight text-[#635bff]">stripe</p>
          {cardNote && <p className="mt-1 text-sm text-amber-800">{cardNote}</p>}
        </div>
        <Button variant="secondary" icon={CreditCard} disabled={!cardAvailable || Boolean(busy)} loading={busy === 'gateway'} loadingText="Opening Stripe…" onClick={onCard}>{cardLabel}</Button>
      </div>
    </div>
  );
}
