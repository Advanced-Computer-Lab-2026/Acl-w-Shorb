import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Clock3,
  Loader2,
  ReceiptText,
  TriangleAlert,
  WalletCards,
} from 'lucide-react';
import { getMyWallet } from '../api/walletApi';
import errorMessage from '../utils/errorMessage';

const currencyFormatter = new Intl.NumberFormat('en-EG', {
  style: 'currency',
  currency: 'EGP',
});

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function formatAmount(amount) {
  if (amount === undefined || amount === null || amount === '') return '—';
  const value = Number(amount);
  return Number.isFinite(value) ? currencyFormatter.format(Math.abs(value)) : '—';
}

function formatDate(date) {
  if (!date) return '—';
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? '—' : dateFormatter.format(value);
}

function TransactionRow({ transaction }) {
  const isCredit = transaction.type === 'credit';
  const isRefund = transaction.reason === 'refund';
  const title = isRefund ? 'Refund' : 'Payment';
  const Icon = isCredit ? ArrowDownLeft : ArrowUpRight;

  return (
    <tr className="border-t border-gray-100 text-sm text-gray-700">
      <td className="px-6 py-5">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isCredit ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
            <Icon aria-hidden="true" className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold text-gray-900">{title}</span>
            <span className="mt-0.5 block text-xs text-gray-500">{isCredit ? 'Credit' : 'Debit'}</span>
          </span>
        </div>
      </td>
      <td className="px-6 py-5">
        <span className="block max-w-[260px] truncate font-medium text-gray-800">
          {transaction.relatedLabel || '—'}
        </span>
        {transaction.reference && <span className="mt-1 block text-xs text-gray-500">{transaction.reference}</span>}
      </td>
      <td className="whitespace-nowrap px-6 py-5 text-gray-600">{formatDate(transaction.createdAt)}</td>
      <td className={`whitespace-nowrap px-6 py-5 text-right font-semibold tabular-nums ${isCredit ? 'text-emerald-700' : 'text-gray-900'}`}>
        {isCredit ? '+' : '−'} {formatAmount(transaction.amount)}
      </td>
      <td className="whitespace-nowrap px-6 py-5 text-right font-medium tabular-nums text-gray-800">
        {formatAmount(transaction.balanceAfter)}
      </td>
    </tr>
  );
}

export default function TransactionHistoryPage() {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState({ balance: null, transactions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setWallet(await getMyWallet());
    } catch (requestError) {
      setError(errorMessage(requestError, 'Wallet history could not be loaded. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchWallet() {
      setLoading(true);
      setError('');
      try {
        const result = await getMyWallet();
        if (active) setWallet(result);
      } catch (requestError) {
        if (active) setError(errorMessage(requestError, 'Wallet history could not be loaded. Please try again.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchWallet();
    return () => { active = false; };
  }, []);

  const { balance, transactions = [] } = wallet;
  const sortedTransactions = [...transactions].sort((a, b) => (
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  ));

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="bg-indigo-950 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-7 lg:px-10">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/10">
              <WalletCards aria-hidden="true" className="h-6 w-6 text-indigo-100" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">Student portal</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">Wallet</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-950"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to dashboard
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8 lg:px-10">
        <section aria-labelledby="wallet-balance-title" className="overflow-hidden rounded-2xl border border-indigo-900/10 bg-white shadow-sm">
          <div className="flex flex-col gap-5 bg-gradient-to-r from-indigo-950 to-indigo-800 px-7 py-7 text-white sm:flex-row sm:items-center sm:justify-between sm:px-9">
            <div>
              <h2 id="wallet-balance-title" className="text-sm font-medium text-indigo-100">Current wallet balance</h2>
              <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums" aria-live="polite">
                {loading && balance == null ? (
                  <span className="inline-flex items-center gap-3 text-2xl font-medium text-indigo-200">
                    <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                    Loading balance
                  </span>
                ) : balance == null ? '—' : formatAmount(balance)}
              </p>
            </div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
              <WalletCards aria-hidden="true" className="h-7 w-7 text-indigo-100" />
            </div>
          </div>
        </section>

        <section aria-labelledby="transaction-history-title" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Wallet activity</p>
              <h2 id="transaction-history-title" className="mt-1 text-xl font-semibold text-gray-900">Transaction history</h2>
            </div>
            {sortedTransactions.length > 0 && (
              <p className="text-sm text-gray-500">{sortedTransactions.length} {sortedTransactions.length === 1 ? 'transaction' : 'transactions'}</p>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            {error ? (
              <div role="alert" className="flex min-h-[280px] flex-col items-center justify-center px-8 py-12 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <TriangleAlert aria-hidden="true" className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-gray-900">Wallet history unavailable</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-gray-600">{error}</p>
                <button
                  type="button"
                  onClick={loadWallet}
                  className="mt-5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                >
                  Try again
                </button>
              </div>
            ) : loading ? (
              <div role="status" className="flex min-h-[280px] items-center justify-center text-sm font-medium text-gray-500">
                <Loader2 aria-hidden="true" className="mr-3 h-5 w-5 animate-spin text-indigo-600" />
                Loading transaction history…
              </div>
            ) : sortedTransactions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left">
                  <caption className="sr-only">Wallet transaction history</caption>
                  <thead className="bg-gray-50">
                    <tr>
                      <th scope="col" className="px-6 py-4 text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Transaction</th>
                      <th scope="col" className="px-6 py-4 text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Related request or payment</th>
                      <th scope="col" className="px-6 py-4 text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Date</th>
                      <th scope="col" className="px-6 py-4 text-right text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Amount</th>
                      <th scope="col" className="px-6 py-4 text-right text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Balance after</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTransactions.map((transaction, index) => (
                      <TransactionRow key={transaction.id || transaction._id || index} transaction={transaction} />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex min-h-[280px] flex-col items-center justify-center px-8 py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  {balance == null ? (
                    <WalletCards aria-hidden="true" className="h-6 w-6" />
                  ) : (
                    <ReceiptText aria-hidden="true" className="h-6 w-6" />
                  )}
                </div>
                <h3 className="text-base font-semibold text-gray-900">No transactions yet</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-gray-500">
                  Refunds and payments will appear here when they are available.
                </p>
                <div className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-gray-400">
                  <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Transactions are listed with the newest first
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
