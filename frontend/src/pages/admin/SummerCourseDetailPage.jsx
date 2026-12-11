// Summer course registration (Sprint 3 extra feature): one summer course. How full it is, until when students can
// register, the price, who teaches it and who registered (what they paid, their classes).
// Administrator: change the seats and staff; close registration early; Confirm (students pay the other half; a draft
// course offering is made to set up and publish) or Cancel with a reason, also after confirming (everything the
// students paid goes back to their wallets); remind the students who still owe the second half.
// Once the summer has ended: record passed or failed for the fully paid students (it goes on their transcript).
// Administrator and Coordinator: once the offering is published, give the fully paid students their classes.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bell, CalendarCheck, CheckCircle2, Lock, LockOpen, Pencil, Save, XCircle } from 'lucide-react';
import {
  Fact, Facts, RecordRow, RecordSheet, RecordWideRow, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import { StatusText } from '../../components/requests/RequestList';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import Button from '../../components/ui/OxfordButton';
import { TextAreaField } from '../../components/ui/FormFields';
import SeatsBar from '../../components/summer/SeatsBar';
import SummerCourseDialog from '../../components/summer/SummerCourseDialog';
import { summerApi } from '../../api/summerApi';
import {
  PAYMENT_METHOD_LABELS, SUMMER_REGISTRATION_LABELS, SUMMER_RESULT_LABELS, formatDateTime, formatDeadlineDay, formatMoney, offeringStatus,
  roundPath,
} from '../../constants/summer';
import errorMessage from '../../utils/errorMessage';
import { textLinkClass } from '../../components/ui/oxford';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const CLOSED = { kind: null, busy: false, error: '' };
const CLASS_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Passed / Failed for one student, saved together with the other rows.
function ResultChoice({ registration: r, value, disabled, onChange }) {
  return (
    <fieldset disabled={disabled} className="flex gap-x-5">
      <legend className="sr-only">Result of {r.student.fullName}</legend>
      {Object.entries(SUMMER_RESULT_LABELS).map(([result, label]) => (
        <label key={result} className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-ink">
          <input type="radio" name={`result-${r.id}`} value={result} checked={value === result} onChange={() => onChange(result)} className="h-4 w-4 accent-indigo-600" />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

export default function SummerCourseDetailPage({ basePath = '/admin/summer', canManage = true }) {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [dialog, setDialog] = useState(CLOSED);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState(null); // { text, rows? } of the last action that did not (fully) work
  const [running, setRunning] = useState(''); // the action without a pop-up that is being saved
  const [editing, setEditing] = useState(false);
  const [results, setResults] = useState({}); // registration id -> the result chosen but not saved yet
  useEffect(() => {
    const controller = new AbortController();
    summerApi.get(id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'The summer course could not be loaded.') }); });
    return () => controller.abort();
  }, [id, attempt]);

  if (state.loading) return <><ReviewHeader backTo={basePath} backLabel="Back to summer courses" /><ReviewLoading label="Loading the summer course…" /></>;
  if (state.error) return <ReviewUnavailable backTo={basePath} backLabel="Back to summer courses" title="Summer course unavailable" message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;

  const o = state.data;
  const open = o.status === 'open';
  const confirmed = o.status === 'confirmed';
  const live = o.registrations.filter((r) => ['registered', 'balance_due', 'paid'].includes(r.status));
  const paidBy = (rows) => rows.reduce((sum, r) => sum + r.payments.filter((p) => p.status === 'succeeded').reduce((s, p) => s + p.amount, 0), 0);
  const received = paidBy(live);
  // What cancelling gives back: each student what they paid, the deposit or the full price.
  const inFull = live.filter((r) => r.status === 'paid').length;
  const refunds = [
    { count: live.length - inFull, paid: 'paid the deposit', back: o.deposit },
    { count: inFull, paid: 'paid in full', back: o.price },
  ].filter((r) => r.count > 0);
  const kept = paidBy(o.registrations.filter((r) => r.status === 'withdrawn')); // deposits of students who withdrew
  const owing = live.filter((r) => r.status === 'balance_due').length;
  const noClasses = live.filter((r) => r.status === 'paid' && !r.classes.length).length;
  const published = o.offeringStatus === 'published';
  // After the summer: every fully paid student gets a result, and classes no longer matter.
  const ended = confirmed && o.summerEnded;
  const chosen = live.filter((r) => results[r.id] && results[r.id] !== r.result);
  const noResult = live.filter((r) => r.status === 'paid' && !r.result).length;
  const run = async (name, request, done) => {
    setRunning(name);
    setMessage('');
    setProblem(null);
    try {
      const result = await request();
      setMessage(done(result));
      if (result.failed?.length) setProblem({ text: `${plural(result.failed.length, 'student')} could not be given classes:`, rows: result.failed });
    } catch (err) {
      setProblem({ text: errorMessage(err, 'That could not be done.') });
    }
    setRunning('');
    setAttempt((n) => n + 1);
  };
  const saveResults = () => run('results', async () => {
    const saved = await summerApi.saveResults(id, chosen.map((r) => ({ registrationId: r.id, result: results[r.id] })));
    setResults({});
    return saved;
  }, (r) => r.message);
  const decide = async () => {
    setProblem(null);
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
        backTo={roundPath(basePath, o.round, o.term?.id)}
        backLabel="Back to summer courses"
        title={`${o.courseCode} ${o.courseName}`}
        meta={[`Round ${o.round}`, o.term?.name, `${o.creditHours} credit hours`]}
        status={offeringStatus(o)}
        actions={canManage && (open || (confirmed && !ended)) && <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setMessage(''); setEditing(true); }}>Edit</Button>}
      />
      {message && <TransientStatus message={message} onDismiss={setMessage} />}
      {problem && (
        <div role="alert" className="text-maroon">
          <p className="font-semibold">{problem.text}</p>
          {problem.rows && <ul className="mt-1 list-disc pl-5">{problem.rows.map((row) => <li key={row.student}>{row.student}: {row.reason}.</li>)}</ul>}
        </div>
      )}

      <RecordSheet>
        <RecordRow label="Registered">
          <div className="max-w-md"><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></div>
          {o.payingCount > 0 && <p className="text-muted">{o.payingCount} more still paying the deposit</p>}
        </RecordRow>
        {open && (
          <RecordRow label="Deadline">
            <p className="text-ink">{o.registrationClosedAt ? `Closed by an administrator on ${formatDateTime(o.registrationClosedAt)}` : `Round ${o.round} registration ${o.deadlinePassed ? 'closed' : 'closes'} ${formatDeadlineDay(o.deadlineDay)}`}</p>
          </RecordRow>
        )}
        <RecordRow label="Teaching">
          {o.instructors.length ? (
            <Facts>
              {[['doctor', 'Doctors'], ['ta', 'TAs']].map(([kind, label]) => {
                const people = o.instructors.filter((i) => i.kind === kind);
                return people.length > 0 && <Fact key={kind} label={label}>{people.map((i) => i.fullName).join(', ')}</Fact>;
              })}
            </Facts>
          ) : <p className="text-muted">No doctor or TA assigned.</p>}
        </RecordRow>
        <RecordRow label="Price">
          <Facts>
            <Fact label="Course"><span className="tabular-nums">{formatMoney(o.price, o.currency)}</span> <span className="text-muted">({o.creditHours} h × {formatMoney(o.pricePerHour, o.currency)})</span></Fact>
            <Fact label="Deposit"><span className="tabular-nums">{formatMoney(o.deposit, o.currency)}</span> <span className="text-muted">paid to register</span></Fact>
            <Fact label="Paid so far"><span className="tabular-nums">{formatMoney(received + kept, o.currency)}</span>{live.length > 0 && <span className="text-muted"> from {plural(live.length, 'student')}</span>}{kept > 0 && <span className="text-muted"> (includes {formatMoney(kept, o.currency)} kept from withdrawn students)</span>}</Fact>
          </Facts>
        </RecordRow>
        {!open && (
          <RecordRow label="Decision">
            <p className="text-ink">
              {o.status === 'confirmed' ? 'Confirmed: the course runs.' : `Cancelled: ${o.cancelReason}`}
            </p>
            <p className="text-sm text-muted">{o.decidedBy} · {formatDateTime(o.decidedAt)}</p>
            {canManage && o.courseOffering && (
              <Link to={`/admin/offerings/${o.courseOffering}`} className={`${textLinkClass} !min-h-0`}>{published ? 'Open the course offering' : 'Set up and publish the course offering'}</Link>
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
                  {confirmed && <th scope="col">{ended ? 'Result' : 'Classes'}</th>}
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {!o.registrations.length && <tr><td colSpan={confirmed ? 6 : 5} className="text-muted">No student has registered yet.</td></tr>}
                {o.registrations.map((r) => {
                  const payments = r.payments.filter((p) => p.status === 'succeeded');
                  return (
                    <tr key={r.id}>
                      <th scope="row" className="!font-normal">
                        <span className="block font-semibold text-ink">{r.student.fullName}</span>
                        <span className="block text-sm tabular-nums text-muted">{r.student.studentId}{r.student.email ? ` · ${r.student.email}` : ''}</span>
                      </th>
                      <td className="whitespace-nowrap">{r.student.major}{r.student.semester ? ` · Semester ${r.student.semester}` : ''}</td>
                      <td className="whitespace-nowrap">{payments.length ? payments.map((p) => <span key={p.id} className="block">{formatMoney(p.amount, r.currency)} · {PAYMENT_METHOD_LABELS[p.method]}</span>) : <span className="text-muted">—</span>}</td>
                      <td className="whitespace-nowrap tabular-nums">{formatDateTime(r.registeredAt) || <span className="text-muted">—</span>}</td>
                      {ended && (
                        <td>
                          {r.status !== 'paid' ? <span className="text-muted">—</span>
                            : canManage ? <ResultChoice registration={r} value={results[r.id] ?? r.result} disabled={running === 'results'} onChange={(result) => setResults((all) => ({ ...all, [r.id]: result }))} />
                              : SUMMER_RESULT_LABELS[r.result] || <span className="text-muted">Not recorded</span>}
                        </td>
                      )}
                      {confirmed && !ended && (
                        <td className="text-sm">
                          {r.classes.length
                            ? r.classes.map((c) => <span key={c.type} className="block whitespace-nowrap">{CLASS_LABELS[c.type]}: {c.times.join(', ')}</span>)
                            : <span className="text-muted">{r.status === 'paid' ? 'Not assigned' : '—'}</span>}
                        </td>
                      )}
                      <td><StatusText status={r.status} label={SUMMER_REGISTRATION_LABELS[r.status] || r.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </RecordWideRow>
      </RecordSheet>

      {(open || confirmed) && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="mr-auto space-y-1 text-sm text-muted">
            {canManage && o.summerStarted && !ended && <p>{o.term?.name} has started, so the course can no longer be cancelled.</p>}
            {ended && <p>{noResult > 0 ? `${plural(noResult, 'student')} without a result.` : live.some((r) => r.result) ? 'Every result is recorded.' : ''} Results go on the students’ transcripts.</p>}
            {confirmed && !ended && noClasses > 0 && !published && <p>Classes can be assigned once the course offering is published.</p>}
          </div>
          {canManage && !o.summerStarted && <Button variant="secondary" icon={XCircle} disabled={Boolean(running)} onClick={() => setDialog({ ...CLOSED, kind: 'cancel' })}>Cancel course</Button>}
          {canManage && open && o.registrationOpen && (
            <Button variant="secondary" icon={Lock} loading={running === 'close'} loadingText="Closing…" onClick={() => run('close', () => summerApi.setRegistration(id, false), () => `Registration for ${o.courseCode} is closed.`)}>Close registration</Button>
          )}
          {canManage && open && o.registrationClosedAt && !o.deadlinePassed && (
            <Button variant="secondary" icon={LockOpen} loading={running === 'open'} loadingText="Opening…" onClick={() => run('open', () => summerApi.setRegistration(id, true), () => `Registration for ${o.courseCode} is open again.`)}>Reopen registration</Button>
          )}
          {canManage && confirmed && !ended && owing > 0 && (
            <Button variant="secondary" icon={Bell} loading={running === 'remind'} loadingText="Sending…" onClick={() => run('remind', () => summerApi.remind(id), (r) => r.message)}>Remind {owing} to pay</Button>
          )}
          {confirmed && !ended && noClasses > 0 && published && (
            <Button icon={CalendarCheck} loading={running === 'classes'} loadingText="Assigning…" onClick={() => run('classes', () => summerApi.assignClasses(id), (r) => (r.assigned ? r.message : ''))}>Assign classes to {plural(noClasses, 'student')}</Button>
          )}
          {canManage && ended && (
            <Button icon={Save} disabled={!chosen.length} loading={running === 'results'} loadingText="Saving…" onClick={saveResults}>{chosen.length ? `Save ${plural(chosen.length, 'result')}` : 'Save results'}</Button>
          )}
          {canManage && open && <Button icon={CheckCircle2} disabled={o.registeredCount < 1} onClick={() => setDialog({ ...CLOSED, kind: 'confirm' })}>Confirm course</Button>}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(dialog.kind)}
        title={dialog.kind === 'confirm' ? `Confirm ${o.courseCode} for the summer?` : `Cancel ${o.courseCode}?`}
        confirmLabel={dialog.kind === 'confirm' ? 'Confirm course' : 'Cancel course'}
        cancelLabel={dialog.kind === 'confirm' ? 'Cancel' : 'Keep course'}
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
            <p>The course will not run.{published ? ' Its course offering goes back to draft.' : ''} {refunds.length ? 'Each student gets back what they paid, to their wallet:' : 'There is nothing to refund.'}</p>
            {refunds.length > 0 && (
              <ul className="divide-y divide-rule border-y border-rule">
                {refunds.map((r) => (
                  <li key={r.paid} className="flex flex-wrap justify-between gap-x-6 py-2 text-ink">
                    <span>{plural(r.count, 'student')} {r.paid}</span>
                    <span className="font-semibold tabular-nums">{formatMoney(r.back, o.currency)}{r.count > 1 ? ' each' : ''}</span>
                  </li>
                ))}
              </ul>
            )}
            <TextAreaField appearance="portal" label="Reason (shown to the students)" value={reason} onChange={setReason} rows={3} maxLength={1000} />
          </div>
        )}
      </ConfirmDialog>
      {editing && (
        <SummerCourseDialog
          title={`Edit ${o.courseCode}`}
          description={`Round ${o.round} · ${o.term?.name}`}
          course={{ id: o.courseId, code: o.courseCode }}
          offering={o}
          least={o.leastStudents}
          saveLabel="Save changes"
          onClose={() => setEditing(false)}
          onSave={async (values) => {
            await summerApi.update(id, values);
            setEditing(false);
            setProblem(null);
            setMessage('Changes saved.');
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
