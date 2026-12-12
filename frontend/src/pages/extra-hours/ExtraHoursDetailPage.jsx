// Reqs 95-96: one extra-hours request for the Advisor who made it and for the advising student it is for
// (Req 90-94, 97: the student settles an approved request here). Status and decision history (Req 95); the Advisor
// can withdraw a pending request after confirming (Req 96). The Coordinator decides on their own page (Req 85-87).
// Laid out like every request page: header, one record sheet of ruled rows, history underneath
// (components/requests/RequestReview.jsx); like the slot-change page, who and when sit under the title and the
// student's schedule is the page's action; Withdraw is a maroon link at the bottom, like Delete on admin pages.
import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, statusLabel } from '../../constants/extraHours';
import { STATUS_TEXT } from '../../constants/requestLists';
import { STUDENT_TYPES } from '../../constants/student';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { CourseCostTable, Eligibility } from '../../components/extra-hours/ExtraHoursParts';
import StudentExtraHoursRequest from './StudentExtraHoursRequest';
import { isExtraHoursSettlement } from './extraHoursView';
import CoordinatorExtraHoursReview from '../../components/extra-hours/CoordinatorExtraHoursReview';
import StudentScheduleDialog from '../../components/student/StudentScheduleDialog';
import {
  DecisionRecord, Fact, Facts, HistoryDetails, RecordRow, RecordSheet, RecordWideRow, ReviewBody, ReviewFooter, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import useBackLink from '../../hooks/useBackLink';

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
  const listTo = listPath(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to requests');
  const report = useExtraHours('detail', id);
  const [busy, setBusy] = useState('');
  // R90-R93: the settlement section reports status changes; the summary shows them without a reload
  // (a reload would unmount the section and its result message).
  const [settlementUpdate, setSettlementUpdate] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.submitted ? 'Request submitted for Coordinator review.' : '');
  const [showSchedule, setShowSchedule] = useState(false); // the student's timetable in a pop-up
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const withdrawTrigger = useRef(null);
  const request = report.data;
  const advisingStudent = user.role === 'student' && user.studentType === STUDENT_TYPES.ADVISING;
  const canShowRequestDrawer = advisingStudent && !isExtraHoursSettlement(new URLSearchParams(location.search));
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

  if (!request && canShowRequestDrawer) return <StudentExtraHoursRequest id={id} report={report} backTo={listTo} />;
  if (report.error && !request) return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Couldn't load the request" message={report.error} onRetry={report.reload} />;
  if (!request) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading request details…" /></>;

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
      status: entry.to,
      previousStatus: entry.from,
      timestamp: entry.at,
      // Automatic steps (no person, or the move into the payment choice) are the system's.
      by: entry.by?.fullName || ((!entry.by || (entry.from === 'not_applicable' && entry.to === 'awaiting_payment_choice')) ? 'System' : ''),
      at: dateTime(entry.at),
      note: entry.note,
    }));

  if (advisingStudent) {
    return <StudentExtraHoursRequest id={id} request={shown} report={report} history={history} backTo={listTo} onSettlementChange={setSettlementUpdate} />;
  }

  return (
    <ReviewBody>
      {/* Like the slot-change page: back to the requests list, who and when under the title (the Advisor only for the
          student, since an Advisor sees their own requests), the student's schedule (in a pop-up) as the one action. */}
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`${request.requestedHours} extra hours`}
        meta={[
          student.fullName || 'Student',
          student.studentId || 'ID not recorded',
          `Submitted ${dateTime(request.createdAt)}`,
          user.role === 'student' && requestedBy?.fullName && `Advisor ${requestedBy.fullName}`,
        ]}
        status={{ value: decision.status, label: decisionText }}
        actions={user.role === 'advisor' && studentId && (
          <button type="button" onClick={() => setShowSchedule(true)} className={secondaryButtonClass}>Student&apos;s schedule</button>
        )}
      />
      {showSchedule && <StudentScheduleDialog studentId={studentId} studentName={student.fullName} onClose={() => setShowSchedule(false)} />}
      {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}
      {error && !confirmWithdraw && (
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-maroon">{error}</p>
          <button type="button" onClick={() => { setError(''); report.reload(); }} className={textLinkClass}>Refresh request</button>
        </div>
      )}

      <RecordSheet>
        <RecordWideRow label="Courses"><CourseCostTable request={request} /></RecordWideRow>
        {request.eligibility && <RecordRow label="Eligibility"><Eligibility eligibility={request.eligibility} /></RecordRow>}
        {/* Staff see how the settlement stands; advising students settle on their own page (StudentExtraHoursRequest). */}
        {settled && (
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
