import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyWallet } from '../api/walletApi';
import errorMessage from '../utils/errorMessage';
import './TransactionHistoryPage.css';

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

  return (
    <tr>
      <th scope="row">
        {transaction.reason === 'refund' ? 'Refund' : 'Payment'}
        <span className="wallet-row-detail">{isCredit ? 'Credit' : 'Debit'}</span>
      </th>
      <td className="wallet-related">
        {transaction.relatedLabel || '—'}
        {transaction.reference && <span className="wallet-row-detail">{transaction.reference}</span>}
      </td>
      <td className="wallet-date">{formatDate(transaction.createdAt)}</td>
      <td className="wallet-number wallet-amount">
        {isCredit ? '+' : '−'} {formatAmount(transaction.amount)}
      </td>
      <td className="wallet-number">{formatAmount(transaction.balanceAfter)}</td>
    </tr>
  );
}

export default function TransactionHistoryPage() {
  const [wallet, setWallet] = useState({ balance: null, transactions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const ledger = useRef(null);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWallet(await getMyWallet());
    } catch (requestError) {
      setError(errorMessage(requestError, ''));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchWallet() {
      setLoading(true);
      setError(null);
      try {
        const result = await getMyWallet();
        if (active) setWallet(result);
      } catch (requestError) {
        if (active) setError(errorMessage(requestError, ''));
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
    <div className="wallet-page">
      <header className="wallet-heading">
        <h1>Wallet</h1>
        <Link to="/student">Back to dashboard</Link>
      </header>

      <dl className="wallet-balance">
        <dt>Balance</dt>
        <dd aria-live="polite">{formatAmount(balance)}</dd>
      </dl>

      <h2 id="wallet-transactions-heading" className="wallet-section-title">Transactions</h2>
      <section
        ref={ledger}
        className="wallet-ledger"
        aria-labelledby="wallet-transactions-heading"
        tabIndex={-1}
      >
        {error !== null ? (
          <div className="wallet-message">
            <div role="alert">
              <h2>Couldn’t load the wallet</h2>
              {error && <p>{error}</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                ledger.current?.focus();
                loadWallet();
              }}
            >
              Try again
            </button>
          </div>
        ) : loading ? (
          <p role="status" className="wallet-message">Loading transactions…</p>
        ) : sortedTransactions.length > 0 ? (
          <>
            <p className="wallet-scroll-hint">Scroll across to see all columns.</p>
            <div className="wallet-table-scroll" role="region" aria-label="Wallet ledger" tabIndex={0}>
              <table className="wallet-table">
                <caption className="sr-only">Wallet transactions, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Transaction</th>
                    <th scope="col">Related request or payment</th>
                    <th scope="col" aria-sort="descending">Date</th>
                    <th scope="col" className="wallet-number">Amount</th>
                    <th scope="col" className="wallet-number">Balance after</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTransactions.map((transaction, index) => (
                    <TransactionRow key={transaction.id || transaction._id || index} transaction={transaction} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="wallet-message" role="status">No transactions yet.</p>
        )}
      </section>
    </div>
  );
}
