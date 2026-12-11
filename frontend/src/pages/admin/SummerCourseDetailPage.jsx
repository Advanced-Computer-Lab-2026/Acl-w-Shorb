// Summer course registration (Sprint 3 extra feature), Administrator: one summer course. How full it is, the
// price and deposit, and who registered (name, ID, programme, status, how they paid). While it is open the
// Administrator decides: Confirm (the course runs; students pay the other half; a draft course offering is made in
// the summer term to set up and publish) or Cancel with a reason (every deposit goes back to the student's wallet).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  Fact, Facts, RecordRow, RecordSheet, RecordWideRow, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import { StatusText } from '../../components/requests/RequestList';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/OxfordButton';
import { TextAreaField } from '../../components/ui/FormFields';
import SeatsBar from '../../components/summer/SeatsBar';
import { summerApi } from '../../api/summerApi';
import {
  PAYMENT_METHOD_LABELS, SUMMER_OFFERING_LABELS, SUMMER_REGISTRATION_LABELS, formatDateTime, formatMoney,
} from '../../constants/summer';
import errorMessage from '../../utils/errorMessage';
import { textLinkClass } from '../../components/ui/oxford';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const BACK = '/admin/summer';
const CLOSED = { kind: null, busy: false, error: '' };

export default function SummerCourseDetailPage() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [dialog, setDialog] = useState(CLOSED);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    summerApi.get(id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'The summer course could not be loaded.') }); });
    return () => controller.abort();
  }, [id, attempt]);

  if (state.loading) return <><ReviewHeader backTo={BACK} backLabel="Back to summer courses" /><ReviewLoading label="Loading the summer course…" /></>;
  if (state.error) return <ReviewUnavailable backTo={BACK} title="Summer course unavailable" message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;

  const o = state.data;
  const open = o.status === 'open';
  const paid = o.registrations.filter((r) => ['registered', 'balance_due', 'paid'].includes(r.status));
  const decide = async () => {
    setDialog((d) => ({ ...d, busy: true, error: '' }));
    try {
      const result = dialog.kind === 'confirm' ? await summerApi.confirm(id) : await summerApi.cancel(id, reason);
      setDialog(CLOSED);
      setReason('');
      setMessage(result.message);
      setAttempt((n) => n + 1);
    } catch (err) {
      setDialog((d) => ({ ...d, busy: false, error: errorMessage(err, 'The decision could not be saved.') }));
    }
  };

  return (
    <div className="space-y-6">
      <ReviewHeader
        backTo={BACK}
        backLabel="Back to summer courses"
        title={`${o.courseCode} · Round ${o.round}`}
        meta={[o.courseName, o.term?.name, `${o.creditHours} credit hours`]}
        status={{ value: o.status, label: SUMMER_OFFERING_LABELS[o.status] || o.status }}
      />
      {message && <p role="status" className="font-semibold text-emerald-800">{message}</p>}

      <RecordSheet>
        <RecordRow label="Registered">
          <div className="max-w-md"><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></div>
        </RecordRow>
        <RecordRow label="Price">
          <Facts>
            <Fact label="Course"><span className="tabular-nums">{formatMoney(o.price, o.currency)}</span> <span className="text-muted">({o.creditHours} h × {formatMoney(o.pricePerHour, o.currency)})</span></Fact>
            <Fact label="Deposit"><span className="tabular-nums">{formatMoney(o.deposit, o.currency)}</span> <span className="text-muted">paid to register</span></Fact>
            <Fact label="Deposits held"><span className="tabular-nums">{formatMoney(paid.length * o.deposit, o.currency)}</span></Fact>
          </Facts>
        </RecordRow>
        {!open && (
          <RecordRow label="Decision">
            <p className="text-ink">
              {o.status === 'confirmed' ? 'Confirmed: the course runs; students pay the remaining half.' : `Cancelled: ${o.cancelReason}`}
            </p>
            <p className="text-sm text-muted">{o.decidedBy} · {formatDateTime(o.decidedAt)}</p>
            {o.courseOffering && (
              <Link to={`/admin/offerings/${o.courseOffering}`} className={`${textLinkClass} !min-h-0`}>Set up the course offering</Link>
            )}
          </RecordRow>
        )}
        <RecordWideRow label="Students">
          <div className="data-card record-table-surface relative overflow-x-auto !p-0" role="region" aria-label="Registered students" tabIndex={0}>
            <table className="record-table min-w-[48rem]">
              <caption className="sr-only">Students who registered for {o.courseCode}, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Programme</th>
                  <th scope="col">Paid</th>
                  <th scope="col">Registered</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {!o.registrations.length && <tr><td colSpan={5} className="text-muted">No student has registered yet.</td></tr>}
                {o.registrations.map((r) => {
                  const deposit = r.payments.find((p) => p.kind === 'deposit' && p.status === 'succeeded');
                  return (
                    <tr key={r.id}>
                      <th scope="row" className="!font-normal">
                        <span className="block font-semibold text-ink">{r.student.fullName}</span>
                        <span className="block text-sm tabular-nums text-muted">{r.student.studentId}{r.student.email ? ` · ${r.student.email}` : ''}</span>
                      </th>
                      <td className="whitespace-nowrap">{r.student.major}{r.student.semester ? ` · Semester ${r.student.semester}` : ''}</td>
                      <td className="whitespace-nowrap">{deposit ? `${formatMoney(deposit.amount, r.currency)} · ${PAYMENT_METHOD_LABELS[deposit.method]}` : <span className="text-muted">—</span>}</td>
                      <td className="whitespace-nowrap tabular-nums">{formatDateTime(r.registeredAt)}</td>
                      <td><StatusText status={r.status} label={SUMMER_REGISTRATION_LABELS[r.status] || r.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </RecordWideRow>
      </RecordSheet>

      {open && (
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" icon={XCircle} onClick={() => setDialog({ ...CLOSED, kind: 'cancel' })}>Cancel course</Button>
          <Button icon={CheckCircle2} disabled={o.registeredCount < 1} onClick={() => setDialog({ ...CLOSED, kind: 'confirm' })}>Confirm course</Button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(dialog.kind)}
        title={dialog.kind === 'confirm' ? `Confirm ${o.courseCode} for the summer?` : `Cancel ${o.courseCode}?`}
        confirmLabel={dialog.kind === 'confirm' ? 'Confirm course' : 'Cancel course'}
        confirmVariant={dialog.kind === 'confirm' ? 'primary' : 'danger'}
        confirmDisabled={dialog.kind === 'cancel' && !reason.trim()}
        loading={dialog.busy}
        error={dialog.error}
        onConfirm={decide}
        onCancel={() => setDialog(CLOSED)}
      >
        {dialog.kind === 'confirm' ? (
          `The ${o.registeredCount} registered student${o.registeredCount === 1 ? '' : 's'} will be asked to pay the remaining ${formatMoney(o.price - o.deposit, o.currency)}. A draft ${o.courseCode} offering is made in ${o.term?.name} for you to set up and publish.`
        ) : (
          <div className="space-y-3">
            <p>The course will not run. {paid.length ? `${paid.length} deposit${paid.length === 1 ? '' : 's'} (${formatMoney(paid.length * o.deposit, o.currency)}) go back to the students' wallets.` : 'No deposit was paid.'}</p>
            <TextAreaField label="Reason (shown to the students)" value={reason} onChange={setReason} rows={3} maxLength={1000} />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
