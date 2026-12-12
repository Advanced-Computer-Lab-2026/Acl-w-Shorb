// Reqs 47-48: one slot-change request for its Advisor or the Coordinator, in three steps like every request page
// (components/requests/RequestReview.jsx): who and when in the header, the student's note, compare the slots, decide.
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import AssignedSlot from '../components/student/AssignedSlot';
import SlotChangeDecisionPanel from '../components/student/SlotChangeDecisionPanel';
import useAuth from '../context/useAuth';
import { canWorkInAdvising } from '../utils/advising';
import {
  DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, Quote, RecordRow, RecordSheet, ReviewBody, ReviewHeader,
  ReviewFooter, ReviewLoading, ReviewUnavailable,
} from '../components/requests/RequestReview';
import { getStaffSlotChangeRequest } from '../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../constants/student';
import { SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { formatReviewDate, reviewBackLink } from '../utils/slotChangeReview';
import StudentScheduleDialog from '../components/student/StudentScheduleDialog';
import errorMessage from '../utils/errorMessage';
import { secondaryButtonClass } from '../components/ui/oxford';
import { ROLES } from '../constants/roles';
import useAutoRefresh from '../hooks/useAutoRefresh';
import useBackLink from '../hooks/useBackLink';

const emptyResult = (id = null) => ({ id, request: null, error: '', unavailable: false });

const OUTCOMES = {
  [SLOT_CHANGE_STATUS.APPROVED]: 'Approved. The student moved to the replacement slot.',
  [SLOT_CHANGE_STATUS.REJECTED]: 'Rejected. The student keeps their current slot.',
  [SLOT_CHANGE_STATUS.WITHDRAWN]: 'Withdrawn by the student before a decision.',
};

export default function SlotChangeReviewDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(emptyResult);
  const [saved, setSaved] = useState('');
  const [showSchedule, setShowSchedule] = useState(false); // the student's timetable in a pop-up

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const request = await getStaffSlotChangeRequest(id, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ ...emptyResult(id), request });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ ...emptyResult(id), error: errorMessage(error, 'Could not load this request. Try again.'), unavailable: [400, 403, 404].includes(error.response?.status) });
      }
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, revision]);

  const reload = () => setRevision((value) => value + 1);
  // Seats and the request's status can change while the page is open (another reviewer, the student withdrawing),
  // so it refreshes on its own instead of a Refresh button. The decision panel keeps the chosen slot and note.
  useAutoRefresh(reload);
  const listTo = reviewBackLink(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to requests');
  const request = result.id === id ? result.request : null;
  const error = result.id === id ? result.error : '';

  if (error) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title={result.unavailable ? 'Request unavailable' : "Couldn't load the request"} message={result.unavailable ? 'This request was removed or is outside your current access.' : error} onRetry={result.unavailable ? null : reload} />;
  }
  if (!request) return <ReviewLoading />;

  const response = request.response;
  const component = labelFor(COMPONENT_LABELS, request.componentType).toLowerCase();
  const pending = request.status === SLOT_CHANGE_STATUS.PENDING;
  const approved = request.status === SLOT_CHANGE_STATUS.APPROVED;
  const history = [...(request.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at)).map((event, index) => ({
    key: index,
    title: `${event.from ? `${labelFor(SLOT_CHANGE_STATUS_LABELS, event.from)} to ` : ''}${labelFor(SLOT_CHANGE_STATUS_LABELS, event.to)}`,
    by: `${event.by?.fullName || 'System'}${event.by?.role ? ` (${event.by.role})` : ''}`,
    at: formatReviewDate(event.at),
    note: event.note && event.note.trim() !== response?.note?.trim() ? event.note : '',
  }));

  // The student's note starts the sheet; the panel adds the comparison and the decision while it is pending.
  // Who, when and (for the Coordinator) which Advisor sit in the line under the title. An Advisor only sees
  // their own students' requests, so the Advisor part is for the Coordinator.
  const requestRows = request.preferenceNote ? <RecordRow label="Student's note"><Quote>{request.preferenceNote}</Quote></RecordRow> : null;
  const historyLink = history.length ? <HistoryDetails events={history} /> : null;

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`${request.course.code} ${component} change`}
        meta={[
          request.student.fullName,
          request.student.studentId,
          request.course.name,
          `Submitted ${formatReviewDate(request.createdAt)}`,
          user.role === ROLES.COORDINATOR && `Advisor ${request.advisor?.fullName || 'not assigned'}`,
        ]}
        status={{ value: request.status, label: labelFor(SLOT_CHANGE_STATUS_LABELS, request.status) }}
        actions={<button type="button" onClick={() => setShowSchedule(true)} className={secondaryButtonClass}>Student&apos;s schedule</button>}
      />
      {showSchedule && <StudentScheduleDialog studentId={request.student.id} studentName={request.student.fullName} onClose={() => setShowSchedule(false)} />}

      {/* Approving and rejecting need the advising system; a removed Advisor only sees the request. */}
      {pending && canWorkInAdvising(user) ? (
        <SlotChangeDecisionPanel
          key={request.id}
          request={request}
          onDecided={(message) => { setSaved(message); reload(); }}
          leadingRows={requestRows}
          history={historyLink}
        />
      ) : (
        <>
          <RecordSheet alignTop>
            {requestRows}
            <RecordRow label="Decision">
              {saved && <DecisionSaved message={saved} type="slot-changes" currentId={request.id} listPath={listTo} />}
              {approved && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-ink">
                  <AssignedSlot slot={request.currentSlot} />
                  <ArrowRight aria-label="changed to" className="h-4 w-4 text-muted" />
                  <AssignedSlot slot={response?.approvedSlot} />
                </div>
              )}
              {/* Not approved: the slot the student keeps (or, while pending, still has). */}
              {!approved && (
                <Facts>
                  <Fact label={`Current ${component}`}><AssignedSlot slot={request.currentSlot} /></Fact>
                </Facts>
              )}
              <DecisionRecord
                outcome={OUTCOMES[request.status] || labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}
                by={request.status === SLOT_CHANGE_STATUS.WITHDRAWN ? undefined : response?.reviewedBy?.fullName}
                at={response?.reviewedAt ? formatReviewDate(response.reviewedAt) : request.withdrawnAt ? formatReviewDate(request.withdrawnAt) : ''}
                note={response?.note}
              />
            </RecordRow>
          </RecordSheet>
          <ReviewFooter history={historyLink} />
        </>
      )}
    </ReviewBody>
  );
}
