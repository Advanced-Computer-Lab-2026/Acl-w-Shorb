// Reqs 95-96: one extra-hours request for the Advisor who made it and for the advising student it is for
// (Req 90-94, 97: the student settles an approved request here). Status and decision history (Req 95); the Advisor
// can withdraw a pending request after confirming (Req 96). The Coordinator decides on their own page (Req 85-87).
// Laid out like every request page: header, one record sheet of ruled rows, history underneath
// (components/requests/RequestReview.jsx).
import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { Undo2 } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, money, statusLabel } from '../../constants/extraHours';
import { STATUS_TEXT } from '../../constants/requestLists';
import { STUDENT_TYPES } from '../../constants/student';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';
import StudentExtraHoursRequest from './StudentExtraHoursRequest';
import { isExtraHoursSettlement } from './extraHoursView';
import CoordinatorExtraHoursReview from '../../components/extra-hours/CoordinatorExtraHoursReview';
import {
  DecisionRecord, Fact, Facts, HistoryDetails, RecordRow, RecordSheet, ReviewBody, ReviewFooter, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';

const listPath = (search) => `/extra-hours${typeof search === 'string' && search.startsWith('?') ? search : ''}`;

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

  if (!request && canShowRequestDrawer) return <StudentExtraHoursRequest id={id} report={report} backTo={backTo} />;
  if (report.error && !request) return <ReviewUnavailable backTo={backTo} title="Couldn't load the request" message={report.error} onRetry={report.reload} />;
  if (!request) return <><ReviewHeader backTo={backTo} /><ReviewLoading label="Loading request details…" /></>;

  // The settlement section's latest status (Req 90-93) replaces the loaded one.
  const shown = settlementUpdate ? { ...request, settlement: { ...request.settlement, ...settlementUpdate } } : request;
  const { decision, settlement, requestedBy } = shown;
  const student = request.studentSnapshot || {};
  const costStatus = { pending: 'Pending approval', approved: 'Approved total' }[decision.status] || 'Requested total';
  const settlementOption = SETTLEMENT_OPTIONS[settlement.option];
  const decisionText = STATUS_TEXT[decision.status] || statusLabel(decision.status);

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
      at: `${dateTime(entry.at)} (Cairo)`,
      note: entry.note,
    }));

  if (advisingStudent) {
    return <StudentExtraHoursRequest id={id} request={shown} report={report} history={history} backTo={backTo} onSettlementChange={setSettlementUpdate} />;
  }

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        title={`${request.requestedHours} extra hours`}
        meta={[student.fullName || 'Student', student.studentId || 'ID not recorded']}
        status={{ value: decision.status, label: decisionText }}
        actions={canWithdraw && (
          <button ref={withdrawTrigger} type="button" className={secondaryButtonClass} aria-haspopup="dialog" onClick={() => setConfirmWithdraw(true)}>
            <Undo2 aria-hidden="true" className="h-4 w-4" />Withdraw request
          </button>
        )}
      />
      {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}
      {error && !confirmWithdraw && (
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-maroon">{error}</p>
          {user.role !== 'advisor' && <button type="button" onClick={() => { setError(''); report.reload(); }} className={textLinkClass}>Refresh request</button>}
        </div>
      )}

      <RecordSheet alignTop>
        <RecordRow label="Request">
          <Facts>
            <Fact label={costStatus}><span className="font-semibold tabular-nums">{money(request.totalCost, request.currency)}</span></Fact>
            <Fact label="Credit hours"><span className="tabular-nums">{request.requestedHours}</span></Fact>
            <Fact label="Requesting Advisor">{requestedBy?.fullName || 'Not recorded'}</Fact>
            {requestedBy?.email && <Fact label="Advisor email"><span className="break-all">{requestedBy.email}</span></Fact>}
            <Fact label="Submitted (Cairo)"><span className="tabular-nums">{dateTime(request.createdAt)}</span></Fact>
            {settlement.status && settlement.status !== 'not_applicable' && <Fact label="Settlement status">{statusLabel(settlement.status)}</Fact>}
            {settlementOption && <Fact label="Settlement option">{settlementOption}</Fact>}
            <Fact label="Request ID"><span className="break-all text-sm tabular-nums">{id}</span></Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Courses"><ExtraHoursSummary request={request} compact quietHeadings /></RecordRow>
        <RecordRow label="Decision">
          {pending
            ? <p className="text-muted">Waiting for the Coordinator’s decision.{canWithdraw ? ' You can withdraw the request until it is decided.' : ''}</p>
            : <DecisionRecord
              outcome={decision.status === 'approved' ? `Approved · settlement ${statusLabel(settlement.status).toLowerCase()}.` : decisionText}
              by={decision.status === 'withdrawn' ? undefined : decision.decidedBy?.fullName}
              at={decision.decidedAt ? dateTime(decision.decidedAt) : ''}
              note={decision.note}
            />}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter history={<HistoryDetails events={history} />} />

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
