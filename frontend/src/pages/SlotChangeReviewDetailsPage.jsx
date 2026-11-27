// Reqs 47-48: one slot-change request for its Advisor or the Coordinator, in three steps like every request page
// (components/requests/RequestReview.jsx): the request, compare the slots, decide.
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import AssignedSlot from '../components/student/AssignedSlot';
import SlotChangeDecisionPanel from '../components/student/SlotChangeDecisionPanel';
import useAuth from '../context/useAuth';
import { canWorkInAdvising } from '../utils/advising';
import {
  DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, Quote, RecordRow, RecordSheet, ReviewBody, ReviewHeader,
  ReviewFooter, ReviewLoading, ReviewUnavailable, StudentLinks,
} from '../components/requests/RequestReview';
import { getStaffSlotChangeRequest } from '../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../constants/student';
import { SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { formatReviewDate, reviewBackLink } from '../utils/slotChangeReview';
import errorMessage from '../utils/errorMessage';
import useAutoRefresh from '../hooks/useAutoRefresh';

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
  const backTo = reviewBackLink(location.state?.listSearch);
  const request = result.id === id ? result.request : null;
  const error = result.id === id ? result.error : '';

  if (error) {
    return <ReviewUnavailable backTo={backTo} title={result.unavailable ? 'Request unavailable' : "Couldn't load the request"} message={result.unavailable ? 'This request was removed or is outside your current access.' : error} onRetry={result.unavailable ? null : reload} />;
  }
  if (!request) return <><ReviewHeader backTo={backTo} /><ReviewLoading /></>;

  const response = request.response;
  const component = labelFor(COMPONENT_LABELS, request.componentType).toLowerCase();
  const pending = request.status === SLOT_CHANGE_STATUS.PENDING;
  const approved = request.status === SLOT_CHANGE_STATUS.APPROVED;
  const history = [...(request.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at)).map((event, index) => ({
    key: index,
    title: `${event.from ? `${labelFor(SLOT_CHANGE_STATUS_LABELS, event.from)} to ` : ''}${labelFor(SLOT_CHANGE_STATUS_LABELS, event.to)}`,
    by: `${event.by?.fullName || 'System'}${event.by?.role ? ` (${event.by.role})` : ''}`,
    at: `${formatReviewDate(event.at)} UTC`,
    note: event.note && event.note.trim() !== response?.note?.trim() ? event.note : '',
  }));

  // The Request and note rows start the sheet; the panel adds the comparison and the decision while it is pending.
  const requestRows = (
    <>
      <RecordRow label="Request">
        <Facts>
          <Fact label={`Current ${component}`}><AssignedSlot slot={request.currentSlot} /></Fact>
          <Fact label="Advisor">{request.advisor?.fullName || 'No advisor'}</Fact>
          <Fact label="Submitted"><span className="tabular-nums">{formatReviewDate(request.createdAt)} UTC</span></Fact>
        </Facts>
        <StudentLinks studentId={request.student.id} links={['', 'schedule']} />
      </RecordRow>
      {request.preferenceNote && <RecordRow label="Student's note"><Quote>{request.preferenceNote}</Quote></RecordRow>}
    </>
  );
  const historyLink = <HistoryDetails events={history} />;

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        title={`${request.course.code} ${component} change`}
        meta={[request.student.fullName, request.student.studentId, request.course.name]}
        status={{ value: request.status, label: labelFor(SLOT_CHANGE_STATUS_LABELS, request.status) }}
      />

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
              {saved && <DecisionSaved message={saved} type="slot-changes" currentId={request.id} listPath={backTo} />}
              {approved && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-ink">
                  <AssignedSlot slot={request.currentSlot} />
                  <ArrowRight aria-label="changed to" className="h-4 w-4 text-muted" />
                  <AssignedSlot slot={response?.approvedSlot} />
                </div>
              )}
              <DecisionRecord
                outcome={OUTCOMES[request.status] || labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}
                by={request.status === SLOT_CHANGE_STATUS.WITHDRAWN ? undefined : response?.reviewedBy?.fullName}
                at={response?.reviewedAt ? `${formatReviewDate(response.reviewedAt)} UTC` : request.withdrawnAt ? `${formatReviewDate(request.withdrawnAt)} UTC` : ''}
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
