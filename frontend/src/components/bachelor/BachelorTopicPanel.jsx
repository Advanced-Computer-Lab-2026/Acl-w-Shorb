// Decision 13 (Bachleor.md): on an advising student's Bachelor project tab, the Advisor sees the student's bachelor
// topic process read-only: before release their ranking and proposal (to guide them), after release their topic.
import { useEffect, useState } from 'react';
import { RecordRow, RecordSheet } from '../requests/RequestReview';
import { StatusText } from '../requests/RequestList';
import { bachelorApi } from '../../api/bachelorApi';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

const PROPOSAL_LABELS = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', revoked: 'Revoked' };

export default function BachelorTopicPanel({ studentId }) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  useEffect(() => {
    let cancelled = false;
    bachelorApi.studentOverview(studentId)
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '' }); })
      .catch((err) => {
        if (cancelled) return;
        // 403: this role doesn't see bachelor topics here (e.g. the Administrator): show nothing.
        setState({ data: null, loading: false, error: err.response?.status === 403 ? 'hidden' : errorMessage(err, 'Could not load the bachelor topic.') });
      });
    return () => { cancelled = true; };
  }, [studentId]);

  if (state.loading) return <p role="status" className="text-muted">Loading the bachelor topic…</p>;
  if (state.error === 'hidden') return null;
  if (state.error) return <p role="alert" className="text-maroon">{state.error}</p>;
  const { data } = state;
  if (!data.cycle) return null;
  const released = data.cycle.stage === 'released';

  return (
    <section aria-labelledby="bachelor-topic-panel" className="space-y-3">
      <h2 id="bachelor-topic-panel" className="font-serif text-2xl font-semibold text-ink">Bachelor topic · {data.cycle.term.name}</h2>
      <RecordSheet alignTop>
        {!data.eligibility?.eligible && (
          <RecordRow label="Takes part"><p className="text-muted">Not yet: {data.eligibility?.reason}</p></RecordRow>
        )}
        {released ? (
          <RecordRow label="Topic">
            {data.assignment?.topic ? (
              <div className="space-y-1">
                <p className="font-semibold text-ink">{data.assignment.topic.title}</p>
                <p className="text-ink">{data.assignment.topic.supervisor?.fullName} · <a href={`mailto:${data.assignment.topic.supervisor?.email}`} className="text-indigo-600 underline underline-offset-4">{data.assignment.topic.supervisor?.email}</a></p>
                <p className="text-sm text-muted">{data.assignment.matchText}</p>
              </div>
            ) : <p className="text-muted">No topic yet. The Coordinator assigns it.</p>}
          </RecordRow>
        ) : (
          <>
            <RecordRow label="Proposal">
              {data.proposal ? (
                <div className="space-y-1">
                  <p className="text-ink">"{data.proposal.title}" with {data.proposal.supervisor}</p>
                  <p className="font-semibold"><StatusText status={data.proposal.status} label={PROPOSAL_LABELS[data.proposal.status]} /></p>
                  {data.proposal.note && <p className="text-sm text-muted">Coordinator: {data.proposal.note}</p>}
                </div>
              ) : <p className="text-muted">None</p>}
            </RecordRow>
            <RecordRow label="Ranking">
              {data.ranking.length ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted">{data.ranking.length} of {data.rankCount} ranked{data.ranking.length < data.rankCount ? ' (incomplete)' : ''} · changes allowed until {formatDeadline(data.cycle.rankingDeadline)}</p>
                  <ol className="list-decimal space-y-0.5 pl-5 text-ink">{data.ranking.map((title) => <li key={title}>{title}</li>)}</ol>
                </div>
              ) : <p className="text-muted">Nothing ranked yet.</p>}
            </RecordRow>
            <RecordRow label="Release"><p className="text-ink">Topics are announced on {formatDeadline(data.cycle.releaseAt)}.</p></RecordRow>
          </>
        )}
      </RecordSheet>
    </section>
  );
}
