// Req 115: an advising student sees the status of their exit-exam requests and the Coordinator's response.
import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import Alert from '../../components/ui/Alert';
import { exitExamApi } from '../../api/exitExamApi';
import errorMessage from '../../utils/errorMessage';
import { DECISION_LABELS, JUSTIFICATION_LABELS, formatDate } from '../../constants/graduationPlans';
import '../RecordView.css';
import './ExitExamRequestsPage.css';

const NEXT_STEP = {
  approved: 'Your advisor can include the exit exam in your graduation plan.',
  rejected: 'Your advisor can review other ways to place the course in your graduation plan.',
};

function ExitExamRequest({ request }) {
  const { courseCode, courseName, requestedAt, requestedBy, justification, explanation, status, response } = request;
  const pending = status === 'pending';
  const statusLabel = pending ? 'Awaiting decision' : DECISION_LABELS[status] ?? status;

  return (
    <article className="exit-exam-record" data-status={status}>
      <header className="exit-exam-record-header">
        <h2>{courseCode}{courseName && <> <span aria-hidden="true">·</span> {courseName}</>}</h2>
        <p className="exit-exam-status">{statusLabel}</p>
      </header>
      <section className="exit-exam-history" aria-label="Request history">
        <ol className="exit-exam-spine">
          <li>
            {requestedAt && <time dateTime={requestedAt}>{formatDate(requestedAt)}</time>}
            <h4>Request submitted</h4>
            <p className="exit-exam-byline">{requestedBy || 'Academic advisor'}</p>
            {justification && <p className="exit-exam-reason">{JUSTIFICATION_LABELS[justification] ?? justification}</p>}
            <p className="exit-exam-copy">{explanation}</p>
          </li>
          <li>
            {response?.decidedAt && <time dateTime={response.decidedAt}>{formatDate(response.decidedAt)}</time>}
            <h4>{pending ? 'Awaiting Coordinator review' : `Request ${statusLabel.toLowerCase()}`}</h4>
            {!pending && response?.decidedBy && <p className="exit-exam-byline">{response.decidedBy} · Coordinator</p>}
            <p className="exit-exam-copy">{pending ? 'No action is needed from you while your request is under review.' : response?.note}</p>
            {NEXT_STEP[status] && <p className="exit-exam-next">{NEXT_STEP[status]}</p>}
          </li>
        </ol>
      </section>
    </article>
  );
}

export default function MyExitExamRequestsPage() {
  const [state, setState] = useState({ loading: true, requests: [], error: '' });

  useEffect(() => {
    let cancelled = false;
    exitExamApi.listMine()
      .then((requests) => { if (!cancelled) setState({ loading: false, requests, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ loading: false, requests: [], error: errorMessage(err, 'Your exit-exam requests could not be loaded.') }); });
    return () => { cancelled = true; };
  }, []);

  const { loading, requests, error } = state;

  return (
    <div className="record-view exit-exam-page">
      <header>
        <h1 className="record-title">Exit Exam Requests</h1>
      </header>
      {loading ? (
        <p className="record-muted" role="status">Loading exit exam requests…</p>
      ) : error ? (
        <Alert>{error}</Alert>
      ) : requests.length === 0 ? (
        <section className="exit-exam-record exit-exam-empty">
          <span className="exit-exam-empty-icon" aria-hidden="true">
            <FileText size={72} strokeWidth={1} />
          </span>
          <h2>No exit exam requests</h2>
          <p>If your advisor submits a request, you’ll see its progress and the Coordinator’s response here.</p>
        </section>
      ) : (
        <ul className="exit-exam-records">{requests.map(request => (
          <li key={request.id}><ExitExamRequest request={request} /></li>
        ))}</ul>
      )}
    </div>
  );
}
