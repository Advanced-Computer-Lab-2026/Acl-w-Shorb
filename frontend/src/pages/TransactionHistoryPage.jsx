import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import BackLink from '../components/ui/BackLink';
import { getMyWallet } from '../api/walletApi';
import errorMessage from '../utils/errorMessage';
import './RecordView.css';

const currency = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' });
const date = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo',
});

function formatAmount(amount) {
  if (amount == null || amount === '') return '—';
  const value = Number(amount);
  return Number.isFinite(value) ? currency.format(value) : '—';
}

function formatDate(value) {
  const timestamp = value ? new Date(value) : null;
  return timestamp && !Number.isNaN(timestamp.getTime()) ? date.format(timestamp) : '—';
}

function TransactionRow({ transaction }) {
  const isCredit = transaction.type === 'credit';
  const rawAmount = transaction.amount;
  const amount = formatAmount(rawAmount == null || rawAmount === '' ? null : Math.abs(Number(rawAmount)));

  return (
    <tr>
      <th scope="row">
        {transaction.reason === 'refund' ? 'Refund' : 'Payment'}
        <span className="record-muted block text-sm font-normal">{isCredit ? 'Credit' : 'Debit'}</span>
      </th>
      <td className="w-[36%] [overflow-wrap:anywhere]">
        {transaction.relatedLabel || '—'}
        {transaction.reference && <span className="record-muted block text-sm">{transaction.reference}</span>}
      </td>
      <td className="whitespace-nowrap tabular-nums">{formatDate(transaction.createdAt)}</td>
      <td className="whitespace-nowrap font-semibold tabular-nums">
        {amount === '—' ? amount : `${isCredit ? '+' : '−'} ${amount}`}
      </td>
      <td className="whitespace-nowrap tabular-nums">{formatAmount(transaction.balanceAfter)}</td>
    </tr>
  );
}

const loadingWallet = { loading: true, wallet: null, error: '' };
const TRANSACTIONS_PER_PAGE = 10;

export default function TransactionHistoryPage() {
  const [{ loading, wallet, error }, setRequest] = useState(loadingWallet);
  const [attempt, setAttempt] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const title = useRef(null);

  useEffect(() => {
    let active = true;
    getMyWallet().then((data) => {
      if (active) setRequest({ loading: false, wallet: data, error: '' });
    }).catch((error) => {
      if (active) setRequest({ loading: false, wallet: null, error: errorMessage(error, 'The wallet is temporarily unavailable.') });
    });
    return () => { active = false; };
  }, [attempt]);

  const transactions = [...(wallet?.transactions ?? [])].sort((a, b) => (
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  ));
  const lastPage = Math.max(0, Math.ceil(transactions.length / TRANSACTIONS_PER_PAGE) - 1);
  const currentPage = Math.min(pageIndex, lastPage);
  const firstRow = currentPage * TRANSACTIONS_PER_PAGE;
  const pageTransactions = transactions.slice(firstRow, firstRow + TRANSACTIONS_PER_PAGE);

  return (
    <>
      <div className="mb-3 px-8">
        <BackLink to="/student">Back to dashboard</BackLink>
      </div>
      <div className="record-view border border-[var(--record-rule)]">
        <h1
          className={error ? 'record-title' : 'record-heading'}
          ref={title}
          tabIndex={-1}
        >
          {error ? 'Couldn’t load the wallet' : (
            <>
              Balance:
              {!loading && (
                <span className="mt-2 block text-[2.125rem] tabular-nums text-[var(--record-navy)]">
                  {formatAmount(wallet?.balance)}
                </span>
              )}
            </>
          )}
        </h1>

        {error ? (
          <div className="record-status">
            <p className="record-error" role="alert">{error}</p>
            <button type="button" className="record-action mt-2" onClick={() => {
              title.current?.focus();
              setRequest(loadingWallet);
              setAttempt((current) => current + 1);
            }}>
              Try again
            </button>
          </div>
        ) : loading && (
          <p className="record-status record-muted" role="status">Loading wallet…</p>
        )}
      </div>

      {!error && !loading && (
        <section className="record-view mt-4 border border-[var(--record-rule)]" aria-labelledby="wallet-transactions">
          <h2 id="wallet-transactions" className="record-heading mb-3">History</h2>
          {transactions.length > 0 ? (
            <div className="record-scroll" role="region" aria-labelledby="wallet-transactions" tabIndex={0}>
              <table className="record-table min-w-[38rem] [&_th]:text-left [&_td]:text-left">
                <caption className="sr-only">Wallet transactions, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Transaction</th>
                    <th scope="col">Related request or payment</th>
                    <th scope="col" aria-sort="descending">Date</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Balance after</th>
                  </tr>
                </thead>
                <tbody>
                  {pageTransactions.map((transaction, index) => (
                    <TransactionRow key={transaction.id || transaction._id || firstRow + index} transaction={transaction} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="record-muted border-t border-[var(--record-rule)] py-4" role="status">No transactions yet.</p>
          )}
          {transactions.length > 0 && (
            <nav aria-label="Transaction history pages" className="ml-auto mt-3 flex w-fit flex-col items-center gap-0.5">
              <div className="flex gap-1">
                <button
                  type="button"
                  className="grid size-7 place-items-center text-[var(--record-navy)] enabled:hover:opacity-70 disabled:opacity-40"
                  aria-label="Previous page"
                  disabled={currentPage === 0}
                  onClick={() => setPageIndex(currentPage - 1)}
                >
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                </button>
                <button
                  type="button"
                  className="grid size-7 place-items-center text-[var(--record-navy)] enabled:hover:opacity-70 disabled:opacity-40"
                  aria-label="Next page"
                  disabled={currentPage === lastPage}
                  onClick={() => setPageIndex(currentPage + 1)}
                >
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </button>
              </div>
              <p role="status" className="record-muted text-xs tabular-nums">
                <span className="sr-only">Page </span>{currentPage + 1} of {lastPage + 1}
              </p>
            </nav>
          )}
        </section>
      )}
    </>
  );
}
