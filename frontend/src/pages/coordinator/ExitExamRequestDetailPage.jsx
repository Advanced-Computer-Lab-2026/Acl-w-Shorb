// Req 109: one exit-exam request, decided in three steps (components/requests/RequestReview.jsx).
// The server has no single-request endpoint, so the page loads the list and picks this request out of it.
// The response note is required for both decisions; the server rejects a second decision (409).
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import {
  DecisionActions, DecisionForm, DecisionProblem, DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, Quote, RecordRow, RecordSheet,
  ReviewBody, ReviewHeader, ReviewLoading, ReviewUnavailable, ReviewFooter, StudentLinks,
} from '../../components/requests/RequestReview';
import { exitExamApi } from '../../api/exitExamApi';
import { JUSTIFICATION_LABELS } from '../../constants/graduationPlans';
import { STATUS_TEXT } from '../../constants/requestLists';
import { requestsPath } from '../../constants/coordinatorRequests';
import { formatCairoDateTime } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import useBackLink from '../../hooks/useBackLink';

const listPath = (search) => `${requestsPath('exit-exams')}${typeof search === 'string' && search.startsWith('?') ? search : ''}`;
const CLOSED = { decision: null, busy: false, error: '' };

export default function ExitExamRequestDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const listTo = listPath(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to requests');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: null, request: null, error: '' });
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [saved, setSaved] = useState('');
  const [problem, setProblem] = useState('');
  const key = `${id}:${revision}`;

  useEffect(() => {
    let cancelled = false;
    exitExamApi.listAll()
      .then((requests) => { if (!cancelled) setResult({ key, request: requests.find((r) => r._id === id) || null, error: '' }); })
      .catch((err) => { if (!cancelled) setResult({ key, request: null, error: errorMessage(err, 'The request could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [id, key]);

  const reload = () => setRevision((n) => n + 1);
  const loading = result.key !== key;
  const request = result.request;

  if (loading && !request) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading /></>;
  if (result.error) return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Couldn't load the request" message={result.error} onRetry={reload} />;
  if (!request) return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Request not found" message="This exit-exam request does not exist. Go back to the list and open another one." />;

  const pending = request.decision.status === 'pending';
  const approving = confirm.decision === 'approved';
  const student = request.studentSnapshot || {};

  const ask = (decision) => {
    if (!note.trim()) { setNoteError('Write a response note for the advisor before deciding.'); return; }
    setProblem('');
    setConfirm({ ...CLOSED, decision });
  };

  const decide = async () => {
    setConfirm((value) => ({ ...value, busy: true, error: '' }));
    try {
      await exitExamApi.decide(request._id, { decision: confirm.decision, note: note.trim() });
      setSaved(`${request.courseCode} exit exam ${confirm.decision === 'approved' ? 'approved' : 'rejected'}.`);
      setConfirm(CLOSED);
      setNote('');
      reload();
    } catch (err) {
      if (err.response?.status === 409) {
        setConfirm(CLOSED);
        setProblem(`${errorMessage(err)} The decision shown below is the one that was saved; yours was not.`);
        reload();
        return;
      }
      setConfirm((value) => ({ ...value, busy: false, error: errorMessage(err, 'The decision could not be saved.') }));
    }
  };

  const history = [
    { key: 'submitted', title: 'Submitted', by: request.requestedBy?.fullName, at: formatCairoDateTime(request.createdAt) },
    ...(!pending && request.decision.decidedAt ? [{ key: 'decided', title: STATUS_TEXT[request.decision.status] || request.decision.status, by: request.decision.decidedBy?.fullName, at: formatCairoDateTime(request.decision.decidedAt) }] : []),
  ];

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`Exit exam for ${request.courseCode}`}
        meta={[student.fullName, student.studentId]}
        status={{ value: request.decision.status, label: STATUS_TEXT[request.decision.status] || request.decision.status }}
      />

      <RecordSheet alignTop>
        <RecordRow label="Request">
          <Facts>
            <Fact label="Reason">{JUSTIFICATION_LABELS[request.justification] || request.justification}</Fact>
            <Fact label="Requested by">{request.requestedBy?.fullName || 'Not recorded'}</Fact>
            <Fact label="Submitted"><span className="tabular-nums">{formatCairoDateTime(request.createdAt)}</span></Fact>
          </Facts>
          {request.student && <StudentLinks studentId={request.student} links={['profile', 'academic-history']} />}
        </RecordRow>
        <RecordRow label="Explanation"><Quote>{request.explanation}</Quote></RecordRow>
        <RecordRow label="Decision">
          <DecisionProblem>{problem}</DecisionProblem>
          {saved && <DecisionSaved message={saved} type="exit-exams" currentId={request._id} listPath={listTo} />}
          {pending ? (
            <DecisionForm
              note={note}
              onNote={(value) => { setNote(value); setNoteError(''); }}
              noteError={noteError}
              noteRequired
            />
          ) : (
            <DecisionRecord
              outcome={request.decision.status === 'approved' ? `Approved: ${request.courseCode} is covered by the exit exam.` : request.decision.status === 'rejected' ? `Rejected: ${request.courseCode} must be placed in a term.` : STATUS_TEXT[request.decision.status]}
              by={request.decision.decidedBy?.fullName}
              at={request.decision.decidedAt ? formatCairoDateTime(request.decision.decidedAt) : ''}
              note={request.decision.note}
            />
          )}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter
        history={<HistoryDetails events={history} />}
        actions={pending && <DecisionActions onReject={() => ask('rejected')} onApprove={() => ask('approved')} approveLabel="Approve exit exam" />}
      />

      <ConfirmDialog
        open={Boolean(confirm.decision)}
        title={approving ? `Approve the exit exam for ${request.courseCode}?` : `Reject the exit exam for ${request.courseCode}?`}
        confirmLabel={approving ? 'Approve' : 'Reject'}
        confirmVariant={approving ? 'primary' : 'danger'}
        loading={confirm.busy}
        error={confirm.error}
        onConfirm={decide}
        onCancel={() => setConfirm(CLOSED)}
      >
        {approving ? `${request.courseCode} can then be covered by the exit exam in ${student.fullName || 'the student'}'s graduation plan. This cannot be undone.` : `The advisor must place ${request.courseCode} in a valid term before submitting the plan. This cannot be undone.`}
      </ConfirmDialog>
    </ReviewBody>
  );
}
