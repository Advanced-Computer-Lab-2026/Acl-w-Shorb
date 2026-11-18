import { useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import useAuth from '../../context/useAuth';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, money, statusLabel } from '../../constants/extraHours';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { TextAreaField } from '../../components/ui/FormFields';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';

const decisionColors = { pending: 'amber', approved: 'green', rejected: 'red', withdrawn: 'gray' };

function RequestOverview({ request, statusRef }) {
  const { studentSnapshot, decision, settlement, eligibility } = request;
  const failedChecks = (eligibility?.checks || []).filter((check) => !check.passed);
  const settlementStatus = settlement.status === 'awaiting_payment_choice'
    ? 'Awaiting student payment choice'
    : statusLabel(settlement.status);

  return (
    <section aria-labelledby="request-student" className="space-y-4">
      <div>
        <h2 id="request-student" className="break-words text-xl font-semibold text-gray-900">
          {studentSnapshot?.fullName || 'Student name unavailable'}
          {studentSnapshot?.studentId && <span className="ml-2 inline-block text-sm font-medium text-gray-600">{studentSnapshot.studentId}</span>}
        </h2>
        <p ref={statusRef} tabIndex={-1} className="mt-2 flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded text-sm text-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
          <Badge color={decisionColors[decision.status]}>{statusLabel(decision.status)}</Badge>
          {decision.status === 'approved' && settlement.status !== 'not_applicable' && <span>{settlementStatus}</span>}
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-4 sm:px-5">
        <h3 className="text-lg font-semibold tabular-nums text-gray-900">
          +{request.requestedHours} credit {request.requestedHours === 1 ? 'hour' : 'hours'} <span aria-hidden="true">·</span> {money(request.totalCost)}
        </h3>
        <ul className="space-y-1 text-sm text-gray-700" aria-label="Requested courses">
          {request.courses.map((course) => (
            <li key={course.course} className="break-words"><span className="font-medium text-gray-900">{course.courseCode}</span>{course.courseName && ` · ${course.courseName}`}</li>
          ))}
        </ul>
        {Number.isFinite(eligibility?.resultingTotalHours) && Number.isFinite(eligibility?.maxTotalHours) && (
          <p className="text-sm text-gray-700">{eligibility.resultingTotalHours} of {eligibility.maxTotalHours} hours after approval</p>
        )}
        {decision.status === 'pending' && (
          <p className="text-sm font-medium text-gray-700">
            {eligibility?.passed === true ? 'Eligibility passed when submitted' : eligibility?.passed === false ? 'Eligibility checks flagged this request' : 'Eligibility result unavailable'}
          </p>
        )}
        {failedChecks.length > 0 && (
          <Alert variant="warning">
            <ul className="list-disc space-y-1 pl-4">
              {failedChecks.map((check) => <li key={check.rule}>{check.message || statusLabel(check.rule)}</li>)}
            </ul>
          </Alert>
        )}
      </div>

      {decision.note && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-gray-900">Coordinator response</h3>
          <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{decision.note}</p>
        </div>
      )}
    </section>
  );
}

function Disclosure({ title, children }) {
  return (
    <details className="border-b border-gray-200">
      <summary className="cursor-pointer rounded py-3 text-sm font-semibold text-gray-800 marker:text-indigo-600 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">{title}</summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}

function RequestDetails({ request }) {
  return (
    <section aria-label="Additional request information" className="border-t border-gray-200">
      <Disclosure title="Pricing and eligibility details">
        <ExtraHoursSummary request={request} />
      </Disclosure>
      <Disclosure title="Submission details">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-gray-600">Requesting advisor</dt>
            <dd className="break-words font-medium text-gray-900">{request.requestedBy?.fullName || 'Not recorded'}</dd>
            {request.requestedBy?.email && <dd className="break-words text-gray-700">{request.requestedBy.email}</dd>}
          </div>
          <div>
            <dt className="text-gray-600">Submitted (Cairo time)</dt>
            <dd className="font-medium text-gray-900">{dateTime(request.createdAt)}</dd>
          </div>
          {request.settlement.option && (
            <div>
              <dt className="text-gray-600">Settlement option</dt>
              <dd className="font-medium text-gray-900">{SETTLEMENT_OPTIONS[request.settlement.option] || statusLabel(request.settlement.option)}</dd>
            </div>
          )}
        </dl>
      </Disclosure>
      <Disclosure title="Request history">
        {request.history?.length ? (
          <ol className="divide-y divide-gray-200 text-sm">
            {request.history.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="space-y-1 py-3 first:pt-0">
                <p className="font-medium text-gray-900">{entry.from ? `${statusLabel(entry.from)} to ${statusLabel(entry.to)}` : statusLabel(entry.to)}</p>
                <p className="break-words text-gray-600">
                  {entry.by?.fullName || 'System'}{entry.by?.email && ` · ${entry.by.email}`} · {dateTime(entry.at)} (Cairo time)
                </p>
                {entry.note && <p className="whitespace-pre-wrap break-words text-gray-700">{entry.note}</p>}
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-gray-600">No history entries have been recorded.</p>}
      </Disclosure>
    </section>
  );
}

function RequestDetail({ id }) {
  const { user } = useAuth();
  const location = useLocation();
  const report = useExtraHours('detail', id);
  const [savedRequest, setSavedRequest] = useState(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [decision, setDecision] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const noteRef = useRef(null);
  const statusRef = useRef(null);
  const request = savedRequest || report.data;
  const pending = request?.decision.status === 'pending' && request?.settlement.status === 'not_applicable';
  const canDecide = pending && user.role === 'coordinator';
  const canWithdraw = pending && user.role === 'advisor' && String(request.requestedBy?.user) === String(user._id);
  const approving = decision === 'approved';
  const studentName = request?.studentSnapshot?.fullName;

  useEffect(() => {
    if (savedRequest) statusRef.current?.focus();
  }, [savedRequest]);

  function ask(nextDecision) {
    if (!note.trim()) {
      setNoteError('Enter a response note before making a decision.');
      noteRef.current?.focus();
      return;
    }
    setError('');
    setDecision(nextDecision);
  }

  async function save(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = action === 'withdraw'
        ? await extraHoursApi.withdraw(id)
        : await extraHoursApi.decide(id, { status: action, note: note.trim() });
      setSavedRequest(updated);
      setDecision(null);
      setConfirmWithdraw(false);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the request. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  function refreshRequest() {
    setDecision(null);
    setConfirmWithdraw(false);
    setError('');
    report.reload();
  }

  const saveError = error && (
    <div className="space-y-2">
      <p>{error}</p>
      <button type="button" onClick={refreshRequest} className="rounded font-semibold underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        Refresh request
      </button>
    </div>
  );

  return (
    <PageShell title="Extra-hours request" backTo="/extra-hours" backLabel="Back to requests">
      <div className="max-w-3xl space-y-5">
        {report.loading && <p role="status">Loading request details…</p>}
        {report.error && <Alert><div className="space-y-3"><p>{report.error}</p><Button variant="secondary" onClick={report.reload}>Try again</Button></div></Alert>}
        {request && <>
          {location.state?.submitted && !savedRequest && pending && <Alert variant="success">Request submitted for coordinator review.</Alert>}
          <RequestOverview request={request} statusRef={statusRef} />

          {canDecide && (
            <section aria-labelledby="review-decision" className="space-y-3">
              <h2 id="review-decision" className="text-lg font-semibold text-gray-900">Review decision</h2>
              <TextAreaField
                ref={noteRef}
                label="Response note (required)"
                name="responseNote"
                autoComplete="off"
                value={note}
                onChange={(value) => { setNote(value); setNoteError(''); }}
                error={noteError}
                required
                maxLength={2000}
                rows={3}
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button onClick={() => ask('approved')}>Approve request</Button>
                <Button variant="secondary" onClick={() => ask('rejected')}>Reject request</Button>
              </div>
            </section>
          )}

          {canWithdraw && (
            <section aria-labelledby="withdraw-request" className="space-y-3">
              <h2 id="withdraw-request" className="text-lg font-semibold text-gray-900">Withdraw request</h2>
              {confirmWithdraw ? <div role="group" aria-label="Confirm withdrawal" className="space-y-3">
                <p className="text-sm text-gray-700">This will remove the request from the coordinator’s queue. You can submit a new request afterward.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={busy} onClick={() => { setConfirmWithdraw(false); setError(''); }}>Keep request</Button>
                  <Button loading={busy} loadingText="Withdrawing…" onClick={() => save('withdraw')}>Confirm withdrawal</Button>
                </div>
              </div> : <Button variant="secondary" onClick={() => setConfirmWithdraw(true)}>Withdraw pending request</Button>}
              <Alert>{saveError}</Alert>
            </section>
          )}

          <RequestDetails request={request} />
          <ConfirmDialog
            open={Boolean(decision)}
            title={`${approving ? 'Approve' : 'Reject'} extra hours${studentName ? ` for ${studentName}` : ''}?`}
            confirmLabel={approving ? 'Approve request' : 'Reject request'}
            confirmVariant={approving ? 'primary' : 'danger'}
            icon={approving ? Check : X}
            loading={busy}
            loadingText="Saving decision…"
            error={saveError}
            onCancel={() => { setDecision(null); setError(''); }}
            onConfirm={() => save(decision)}
          >
            <p>{approving
              ? 'Approval rechecks eligibility and cost. The student must complete settlement before the extra hours become usable.'
              : 'This closes the request as rejected and records your response note.'}</p>
            <p className="mt-3 font-semibold text-gray-900">Response note</p>
            <p className="whitespace-pre-wrap break-words">{note.trim()}</p>
          </ConfirmDialog>
        </>}
      </div>
    </PageShell>
  );
}

export default function ExtraHoursDetailPage() {
  const { id } = useParams();
  return <RequestDetail key={id} id={id} />;
}
