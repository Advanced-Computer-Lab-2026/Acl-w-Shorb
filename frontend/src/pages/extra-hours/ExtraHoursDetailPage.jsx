// Reqs 95-96: one extra-hours request for the Advisor who made it and for the advising student it is for
// (Req 90-94, 97: the student settles an approved request here). Status and decision history (Req 95); the Advisor
// can withdraw a pending request after confirming (Req 96). The Coordinator decides on their own page (Req 85-87).
// Laid out like every request page: header, one record sheet of ruled rows, history underneath
// (components/requests/RequestReview.jsx); like the slot-change page, who and when sit under the title and the
// student's schedule is the page's action; Withdraw is a maroon link at the bottom, like Delete on admin pages.
import { useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, checkLabel, dateTime, money, statusLabel } from '../../constants/extraHours';
import { STATUS_TEXT } from '../../constants/requestLists';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import StudentSettlement from '../../components/extra-hours/StudentSettlement';
import CoordinatorExtraHoursReview from '../../components/extra-hours/CoordinatorExtraHoursReview';
import {
  DecisionRecord, Fact, Facts, HistoryDetails, RecordRow, RecordSheet, ReviewBody, ReviewFooter, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';

const listPath = (search) => `/extra-hours${typeof search === 'string' && search.startsWith('?') ? search : ''}`;

// What the decision means, like the slot-change page's outcomes (the status itself is beside the title).
// The student reads it about themselves.
const OUTCOMES = {
  staff: {
    approved: 'Approved. The student pays now or adds the cost to the next installment.',
    rejected: 'Rejected. The student keeps the standard allowance.',
    withdrawn: 'Withdrawn by the Advisor before a decision.',
  },
  student: {
    approved: 'Approved. You pay now or add the cost to your next installment.',
    rejected: 'Rejected. You keep the standard allowance.',
    withdrawn: 'Withdrawn by your Advisor before a decision.',
  },
};

const pricingLabel = (course) => (typeof course.isRepeated !== 'boolean' ? 'Not recorded' : course.isRepeated ? 'Repeated course' : 'New course');

// The requested courses and their cost, in the course catalogue's table style, every column shown (no
// "Show pricing details" toggle) and the total on the last row, so the total and hours are read here once.
function CourseCostTable({ request }) {
  const currency = request.currency || 'EGP';
  return (
    <div className="data-card record-table-surface overflow-x-auto !p-0" role="region" aria-label="Courses and cost" tabIndex={0}>
      <table className="record-table min-w-[36rem]">
        <caption className="sr-only">Requested courses and their cost in {currency}</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Pricing</th>
            <th scope="col" className="data-end">Hours</th>
            <th scope="col" className="data-end">Per hour</th>
            <th scope="col" className="data-end">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {request.courses.map((course) => (
            <tr key={course.course ?? course.id}>
              <th scope="row" className="!font-normal">
                <span className="block whitespace-nowrap font-semibold text-ink">{course.courseCode}</span>
                <span className="block text-ink">{course.courseName}</span>
              </th>
              <td className="whitespace-nowrap">{pricingLabel(course)}</td>
              <td className="data-end tabular-nums">{course.creditHours}</td>
              <td className="data-end whitespace-nowrap tabular-nums">{money(course.pricePerHour, currency)}</td>
              <td className="data-end whitespace-nowrap tabular-nums">{money(course.subtotal, currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" colSpan={2}>Total</th>
            <td className="data-end tabular-nums">{request.requestedHours}</td>
            <td />
            <td className="data-end whitespace-nowrap tabular-nums">{money(request.totalCost, currency)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// The hours the request is checked against, then every check with a tick or a cross (like the Bachelor
// project row on the student's profile), all visible instead of behind "Eligibility details".
function Eligibility({ eligibility }) {
  const checks = eligibility.checks ?? [];
  return (
    <div className="space-y-4">
      {eligibility.bachelorSemester ? (
        <p className="max-w-prose text-ink">
          Bachelor semester: the project takes the {eligibility.standardAllowance}-hour standard allowance, so every course taken with it is extra hours.
          The 34-hour and three-hour limits do not apply; at most two core and two humanities courses can be taken with the project.
        </p>
      ) : (
        <Facts>
          <Fact label="Standard allowance"><span className="tabular-nums">{eligibility.standardAllowance} h</span></Fact>
          <Fact label="Resulting total"><span className="tabular-nums">{eligibility.resultingTotalHours} of {eligibility.maxTotalHours} h</span> <span className="text-muted">including other active requests</span></Fact>
        </Facts>
      )}
      {checks.length > 0 && (
        <ul className="space-y-2">
          {checks.map((check) => (
            <li key={check.rule} className="flex items-start gap-2 text-ink">
              {check.passed
                ? <Check aria-label="Passed" className="mt-1 h-4 w-4 shrink-0 text-emerald-700" />
                : <X aria-label="Blocked" className="mt-1 h-4 w-4 shrink-0 text-maroon" />}
              <span className={check.passed ? undefined : 'text-maroon'}>{checkLabel(check)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ExtraHoursDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  // The Coordinator decides, so their view is laid out in the three review steps; students and Advisors keep theirs.
  if (user.role === 'coordinator') return <CoordinatorExtraHoursReview key={id} id={id} />;
  return <RequestDetail key={id} id={id} />;
}

function RequestDetail({ id }) {
  const { user } = useAuth();
  const location = useLocation();
  const backTo = listPath(location.state?.listSearch);
  const report = useExtraHours('detail', id);
  const [busy, setBusy] = useState('');
  // R90-R93: the settlement section reports status changes; the summary shows them without a reload
  // (a reload would unmount the section and its result message).
  const [settlementUpdate, setSettlementUpdate] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.submitted ? 'Request submitted for Coordinator review.' : '');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const withdrawTrigger = useRef(null);
  const request = report.data;
  const studentCanSettle = user.role === 'student' && request?.decision.status === 'approved';
  const pending = request?.decision.status === 'pending' && request.settlement.status === 'not_applicable'
    && !request.activatedAt && !request.cancellation?.cancelledAt;
  const canWithdraw = pending && user.role === 'advisor' && canWorkInAdvising(user) && String(request.requestedBy?.user) === String(user._id);

  const withdraw = async () => {
    setBusy('withdraw');
    setError('');
    setSuccess('');
    try {
      await extraHoursApi.withdraw(id);
      setSuccess('Request withdrawn.');
      setConfirmWithdraw(false);
      report.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  // Closing the dialog after a failed withdrawal also reloads, so the page shows what the server now holds.
  const closeWithdraw = () => {
    setConfirmWithdraw(false);
    if (error) { setError(''); report.reload(); }
    requestAnimationFrame(() => withdrawTrigger.current?.focus());
  };

  if (report.error && !request) return <ReviewUnavailable backTo={backTo} title="Couldn't load the request" message={report.error} onRetry={report.reload} />;
  if (!request) return <><ReviewHeader backTo={backTo} /><ReviewLoading label="Loading request details…" /></>;

  // The settlement section's latest status (Req 90-93) replaces the loaded one.
  const shown = settlementUpdate ? { ...request, settlement: { ...request.settlement, ...settlementUpdate } } : request;
  const { decision, settlement, requestedBy } = shown;
  const student = request.studentSnapshot || {};
  const studentId = request.student?._id || request.student;
  const settlementOption = SETTLEMENT_OPTIONS[settlement.option];
  const decisionText = STATUS_TEXT[decision.status] || statusLabel(decision.status);
  const settled = settlement.status && settlement.status !== 'not_applicable';

  const history = (request.history ?? []).map((entry, index) => ({ entry, index }))
    .sort((a, b) => (Date.parse(a.entry.at) || 0) - (Date.parse(b.entry.at) || 0) || a.index - b.index)
    .map(({ entry, index }) => ({
      key: index,
      title: statusLabel(entry.to),
      // Automatic steps (no person, or the move into the payment choice) are the system's.
      by: entry.by?.fullName || ((!entry.by || (entry.from === 'not_applicable' && entry.to === 'awaiting_payment_choice')) ? 'System' : ''),
      at: dateTime(entry.at),
      note: entry.note,
    }));

  return (
    <ReviewBody>
      {/* Like the slot-change page: who and when in the line under the title (the Advisor only for the student,
          since an Advisor sees their own requests), the student's schedule as the page's one action. */}
      <ReviewHeader
        backTo={null}
        title={`${request.requestedHours} extra hours`}
        meta={[
          student.fullName || 'Student',
          student.studentId || 'ID not recorded',
          `Submitted ${dateTime(request.createdAt)}`,
          user.role === 'student' && requestedBy?.fullName && `Advisor ${requestedBy.fullName}`,
        ]}
        status={{ value: decision.status, label: decisionText }}
        actions={user.role === 'advisor' && studentId && (
          <Link to={`/students/${studentId}/schedule`} className={secondaryButtonClass}>Student&apos;s schedule</Link>
        )}
      />
      {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}
      {error && !confirmWithdraw && (
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-maroon">{error}</p>
          <button type="button" onClick={() => { setError(''); report.reload(); }} className={textLinkClass}>Refresh request</button>
        </div>
      )}

      <RecordSheet>
        <RecordRow label="Courses"><CourseCostTable request={request} /></RecordRow>
        {request.eligibility && <RecordRow label="Eligibility"><Eligibility eligibility={request.eligibility} /></RecordRow>}
        {/* The student settles here (Req 90-94); everyone else sees how it stands. */}
        {studentCanSettle
          ? <RecordRow label="Settlement"><StudentSettlement request={{ id }} onSettlementChange={setSettlementUpdate} /></RecordRow>
          : settled && (
            <RecordRow label="Settlement">
              <Facts>
                <Fact label="Option">{settlementOption || <span className="text-muted">Not chosen yet</span>}</Fact>
                <Fact label="Status">{statusLabel(settlement.status)}</Fact>
              </Facts>
            </RecordRow>
          )}
        <RecordRow label="Decision">
          {pending
            ? <p className="text-muted">Waiting for the Coordinator’s decision.</p>
            : <DecisionRecord
              outcome={OUTCOMES[user.role === 'student' ? 'student' : 'staff'][decision.status] || decisionText}
              by={decision.status === 'withdrawn' ? undefined : decision.decidedBy?.fullName}
              at={decision.decidedAt ? dateTime(decision.decidedAt) : ''}
              note={decision.note}
            />}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter history={<HistoryDetails events={history} />} />

      {/* Withdraw is kept apart from the page's action, like "Delete course" on the admin pages. */}
      {canWithdraw && (
        <div className="flex justify-start border-t border-rule pt-4">
          <button
            ref={withdrawTrigger}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setConfirmWithdraw(true)}
            className={textLinkClass.replace('text-indigo-600', 'text-maroon')}
          >
            Withdraw request
          </button>
        </div>
      )}

      {canWithdraw && (
        <ConfirmDialog
          open={confirmWithdraw}
          title="Withdraw this request?"
          confirmLabel="Confirm withdrawal"
          loading={busy === 'withdraw'}
          error={error}
          onConfirm={withdraw}
          onCancel={closeWithdraw}
        >
          It will leave the Coordinator’s review queue. You can submit a new request afterward.
        </ConfirmDialog>
      )}
    </ReviewBody>
  );
}
