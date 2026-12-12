// Summer course registration (Sprint 3 extra feature), student (normal or advising).
//   Mine      the student's registrations come first: what they paid, what is still due and classes.
//   Rounds    Round 1 and Round 2 of the summer of the student's academic year: only the courses this student can take (offered in summer,
//             their programme, prerequisites passed, not already passed), the hours used against the round's cap
//             (10 · 12 in the last summer · 8 on probation), price, deposit (half) and seats.
//   Full      only a paid deposit holds a seat: once the course is full it can no longer be paid for.
//   Register  pay the deposit: from the wallet when its balance covers it, otherwise by card (Stripe test page).
//             Once a course is confirmed the remaining half is paid the same way.
//   Withdraw  until the course is confirmed or the round's registration closes; the deposit goes back to their wallet.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import Dialog from '../../components/ui/Dialog';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import PaymentMethods from '../../components/ui/PaymentMethods';
import { StatusText } from '../../components/requests/RequestList';
import SeatsBar from '../../components/summer/SeatsBar';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { summerApi } from '../../api/summerApi';
import { SUMMER_REGISTRATION_LABELS, formatDateTime, formatDeadlineDay, formatMoney } from '../../constants/summer';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const rowLink = 'text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50';

const paidTotal = (r) => r.payments.filter((p) => p.status === 'succeeded').reduce((sum, p) => sum + p.amount, 0);

// Pay one amount (the deposit or the remaining half) from the wallet or by card, with the same two choices as
// paying for extra hours.
function PayDialog({ title, terms, amount, currency, balance, cardPayments, busy, error, closed, onPay, onClose }) {
  return (
    <Dialog open size="lg" appearance="record" title={title} description={closed ? undefined : `Amount due: ${formatMoney(amount, currency)}`} busy={Boolean(busy)} onClose={onClose}
      footer={<button type="button" disabled={Boolean(busy)} onClick={onClose} className={secondaryButtonClass}>{closed ? 'Close' : 'Cancel'}</button>}>
      <div className="space-y-4">
        {terms && !closed && <p className="text-ink">{terms}</p>}
        {!closed && (
          <PaymentMethods
            walletText={`Balance: ${formatMoney(balance, currency)}`}
            covers={balance >= amount}
            cardAvailable={cardPayments}
            cardNote={!cardPayments && 'Card payments are temporarily unavailable.'}
            busy={busy}
            onWallet={() => onPay('wallet')}
            onCard={() => onPay('gateway')}
          />
        )}
        {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      </div>
    </Dialog>
  );
}

export default function SummerCoursesPage() {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState({ success: '', error: '' });
  const [pay, setPay] = useState(null); // { kind: 'deposit' | 'balance', offering?, registration? }
  const [payState, setPayState] = useState({ busy: '', error: '' });
  const [withdrawing, setWithdrawing] = useState(null);
  const [withdrawState, setWithdrawState] = useState({ busy: false, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    summerApi.mine({ signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'Summer courses could not be loaded.') }); });
    return () => controller.abort();
  }, [attempt]);

  const checked = useRef(new Set()); // registrations whose card payment was already looked up on this visit
  // Back from Stripe: read the real outcome from the server (never from the address bar).
  const checkout = params.get('checkout');
  const returnedId = params.get('registration');
  useEffect(() => {
    if (!checkout || !returnedId) return;
    checked.current.add(returnedId);
    setParams({}, { replace: true });
    summerApi.confirmPayment(returnedId, checkout === 'cancel')
      .then((result) => {
        const status = result.registration?.status;
        if (result.pending) setMessage({ success: '', error: 'The card payment is not finished yet. Try again in a moment.' });
        else if (status === 'registered') setMessage({ success: `You are registered for ${result.registration.courseCode}. Deposit paid by card.`, error: '' });
        else if (status === 'paid') setMessage({ success: `${result.registration.courseCode} is fully paid.`, error: '' });
        else setMessage({ success: '', error: result.error || 'The card payment did not go through; nothing was charged.' });
        setAttempt((n) => n + 1);
      })
      .catch((err) => setMessage({ success: '', error: errorMessage(err, 'The card payment could not be checked.') }));
  }, [checkout, returnedId, setParams]);

  // A card payment finished on Stripe's page without coming back here (tab closed): settle it when the page opens.
  useEffect(() => {
    const open = (state.data?.registrations || []).filter((r) => !checked.current.has(r.id)
      && r.payments.some((p) => p.method === 'gateway' && p.status === 'initiated'));
    if (!open.length) return;
    open.forEach((r) => checked.current.add(r.id));
    Promise.all(open.map((r) => summerApi.confirmPayment(r.id).catch(() => ({ pending: true })))) // still shown as in progress
      .then((results) => { if (results.some((result) => !result.pending)) setAttempt((n) => n + 1); });
  }, [state.data]);

  // Reads the page again before saying it worked, so the amounts and seats on it match the message.
  const reload = async (success) => {
    try {
      const data = await summerApi.mine();
      setState({ loading: false, data, error: '' });
    } catch { setAttempt((n) => n + 1); }
    setMessage({ success, error: '' });
    window.scrollTo({ top: 0 });
  };
  const doPay = async (method) => {
    setPayState({ busy: method, error: '' });
    try {
      const result = pay.kind === 'deposit'
        ? await summerApi.register(pay.offering.id, method)
        : await summerApi.payBalance(pay.registration.id, method);
      if (result.checkoutUrl) { window.location.assign(result.checkoutUrl); return; }
      await reload(pay.kind === 'deposit' ? `You are registered for ${result.registration.courseCode}. Deposit paid from your wallet.` : `${result.registration.courseCode} is fully paid.`);
      setPay(null);
      setPayState({ busy: '', error: '' });
    } catch (err) {
      // 409: it can no longer be paid for (for example the course filled up), so the dialog only says why.
      const closed = err.response?.status === 409;
      setPayState({ busy: '', error: errorMessage(err, 'The payment could not be made.'), closed });
      if (closed) setAttempt((n) => n + 1);
    }
  };
  // A card payment left unfinished (the student closed Stripe's page): close it so they can register again.
  const cancelPayment = async (reg) => {
    try {
      const result = await summerApi.confirmPayment(reg.id, true);
      if (result.registration?.status === 'registered') await reload(`The card payment had gone through: you are registered for ${reg.courseCode}.`);
      else await reload(`The card payment for ${reg.courseCode} was cancelled; nothing was charged.`);
    } catch (err) {
      setMessage({ success: '', error: errorMessage(err, 'The payment could not be cancelled.') });
    }
  };
  const doWithdraw = async () => {
    setWithdrawState({ busy: true, error: '' });
    try {
      const result = await summerApi.withdraw(withdrawing.id);
      await reload(result.message);
      setWithdrawing(null);
      setWithdrawState({ busy: false, error: '' });
    } catch (err) {
      setWithdrawState({ busy: false, error: errorMessage(err, 'The registration could not be withdrawn.') });
    }
  };

  if (state.loading) return <div className="space-y-6"><PageHeader title="Summer courses" /><p role="status" className="text-muted">Loading summer courses…</p></div>;
  if (state.error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Summer courses" />
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">{state.error}<button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button></p>
      </div>
    );
  }

  const { summer, rounds, registrations, walletBalance, cardPayments } = state.data;
  const anyCourses = rounds.some((r) => r.offerings.length);

  return (
    <div className="space-y-8">
      <PageHeader title="Summer courses" />
      {message.success && <p role="status" className="font-semibold text-emerald-800">{message.success}</p>}
      {message.error && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}

      {registrations.length > 0 && (
        <section aria-labelledby="my-summer" className="space-y-3">
          <h2 id="my-summer" className="border-b-2 border-indigo-600 pb-2 font-serif text-2xl font-semibold text-ink">My registrations</h2>
          <div className="data-card record-table-surface relative overflow-x-auto !p-0" role="region" aria-label="My summer registrations" tabIndex={0}>
            <table className="record-table min-w-[48rem]">
              <caption className="sr-only">Your summer course registrations, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Round</th>
                  <th scope="col" className="data-end">Paid</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="!font-normal">
                      <span className="font-semibold text-ink">{r.courseCode}</span> <span className="text-ink">{r.courseName}</span>
                      <span className="block text-sm text-muted">{r.registeredAt ? `Registered ${formatDateTime(r.registeredAt)}` : ''}</span>
                      {r.classes.map((c) => <span key={c.type} className="block text-sm text-ink"><span className="capitalize">{c.type}</span>: {c.times.join(', ')}{c.instructor ? ` · ${c.instructor}` : ''}</span>)}
                    </th>
                    <td className="whitespace-nowrap">Round {r.round} <span className="block text-sm text-muted">{r.termName}</span></td>
                    <td className="data-end whitespace-nowrap tabular-nums">
                      {formatMoney(paidTotal(r), r.currency)}
                      {['refunded', 'withdrawn'].includes(r.status) && <span className="block text-sm text-muted">back in your wallet</span>}
                    </td>
                    <td><StatusText status={r.status} label={SUMMER_REGISTRATION_LABELS[r.status] || r.status} /></td>
                    <td className="data-end space-x-5 whitespace-nowrap">
                      {r.status === 'balance_due' && (
                        <button type="button" className={rowLink} onClick={() => { setPayState({ busy: '', error: '' }); setPay({ kind: 'balance', registration: r }); }}>
                          Pay {formatMoney(r.balance, r.currency)}
                        </button>
                      )}
                      {r.canWithdraw && (
                        <button type="button" className={`${rowLink} !font-normal !text-muted hover:!text-ink`} onClick={() => { setWithdrawState({ busy: false, error: '' }); setWithdrawing(r); }}>
                          Withdraw<span className="sr-only"> from {r.courseCode}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!rounds.length && <p className="text-muted">{summer || 'Summer'} is not open for registration yet.</p>}
      {rounds.length > 0 && !anyCourses && <p className="text-muted">No summer course you can take is open for registration yet.</p>}

      {rounds.filter((r) => r.offerings.length).map((round) => (
        <section key={`${round.termId}-${round.round}`} aria-labelledby={`round-${round.termId}-${round.round}`} className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-2 border-indigo-600 pb-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 id={`round-${round.termId}-${round.round}`} className="font-serif text-2xl font-semibold text-ink">Round {round.round}</h2>
              <span className="text-muted">{round.termName}</span>
            </div>
            <p className="tabular-nums text-ink">Registration {round.deadlinePassed ? 'closed' : 'closes'} <span className="font-semibold">{formatDeadlineDay(round.deadlineDay)}</span> <span aria-hidden="true" className="mx-1 text-muted">·</span> <span className="font-semibold">{round.used} of {round.cap}</span> credit hours</p>
          </div>
          <div className="data-card record-table-surface relative overflow-x-auto !p-0" role="region" aria-label={`Round ${round.round} courses`} tabIndex={0}>
            <table className="record-table min-w-[60rem] table-fixed">
              <caption className="sr-only">Summer courses you can take in Round {round.round}</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col" className="w-[8%] !text-center">Credits</th>
                  <th scope="col" className="data-end w-[15%]">Price</th>
                  <th scope="col" className="data-end w-[14%]">Deposit</th>
                  <th scope="col" className="w-[17%]">Seats</th>
                  <th scope="col" className="w-[21%]"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {round.offerings.map((o) => {
                  const reg = o.myRegistration;
                  const overCap = round.used + o.creditHours > round.cap;
                  const full = o.seatsLeft < 1;
                  return (
                    <tr key={o.id}>
                      <th scope="row" className="!font-normal">
                        <span className="font-semibold text-ink">{o.courseCode}</span> <span className="text-ink">{o.courseName}</span>
                      </th>
                      <td className="!text-center tabular-nums">{o.creditHours}</td>
                      <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(o.price, o.currency)}</td>
                      <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(o.deposit, o.currency)}</td>
                      <td><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></td>
                      <td className="data-end whitespace-nowrap">
                        {full && (!reg || reg.status === 'paying') ? <span className="text-sm text-muted">Course limit reached</span> : reg?.status === 'paying' ? (
                          <span className="inline-flex items-center gap-x-4">
                            <StatusText status={reg.status} label={SUMMER_REGISTRATION_LABELS[reg.status]} />
                            <button type="button" className={`${rowLink} !font-normal !text-muted hover:!text-ink`} onClick={() => cancelPayment(reg)}>Cancel payment<span className="sr-only"> for {o.courseCode}</span></button>
                          </span>
                        ) : reg ? <StatusText status={reg.status} label={SUMMER_REGISTRATION_LABELS[reg.status] || reg.status} />
                          : overCap ? <span className="text-sm text-muted">Over your {round.cap} h</span>
                            : <button type="button" className={rowLink} onClick={() => { setPayState({ busy: '', error: '' }); setPay({ kind: 'deposit', offering: o }); }}>Register<span className="sr-only"> for {o.courseCode}</span></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {pay && (
        <PayDialog
          title={pay.kind === 'deposit' ? `Register for ${pay.offering.courseCode}` : `Pay the rest of ${pay.registration.courseCode}`}
          terms={pay.kind === 'deposit' && `This is half the price. The other ${formatMoney(pay.offering.price - pay.offering.deposit, pay.offering.currency)} is due once the course is confirmed. You can withdraw and get your deposit back until then, or until registration for this round closes.`}
          amount={pay.kind === 'deposit' ? pay.offering.deposit : pay.registration.balance}
          currency={pay.kind === 'deposit' ? pay.offering.currency : pay.registration.currency}
          balance={walletBalance}
          cardPayments={cardPayments}
          busy={payState.busy}
          error={payState.error}
          closed={payState.closed}
          onPay={doPay}
          onClose={() => setPay(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(withdrawing)}
        title={`Withdraw from ${withdrawing?.courseCode}?`}
        confirmLabel="Withdraw"
        loading={withdrawState.busy}
        error={withdrawState.error}
        onConfirm={doWithdraw}
        onCancel={() => setWithdrawing(null)}
      >
        You give up your place. The {formatMoney(withdrawing && paidTotal(withdrawing), withdrawing?.currency)} you paid goes back to your wallet.
      </ConfirmDialog>
    </div>
  );
}
