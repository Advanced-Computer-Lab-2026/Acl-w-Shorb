// Sprint 3 B1, B4 (Bachleor.md): the student's bachelor topic page. It shows whether a cycle is published, whether
// the student takes part (and why not), the cycle's dates, and leads to the topics once they open.
// Every student can open it; the backend decides eligibility and gives the reason in the student's words.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lightbulb } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import CycleTimeline from '../../components/bachelor/CycleTimeline';
import { RecordRow, RecordSheet } from '../../components/requests/RequestReview';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useAuth from '../../context/useAuth';
import { formatDay, formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

export default function BachelorPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    bachelorApi.studentCycle()
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load your bachelor topics.') }); });
    return () => { cancelled = true; };
  }, [attempt]);
  const retry = () => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1); };

  let body;
  if (state.loading) body = <p role="status" className="text-muted">Loading…</p>;
  else if (state.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}
        <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!state.data.cycle) {
    body = (
      <EmptyState
        icon={Lightbulb}
        title="No bachelor topics yet"
        description="The Coordinator publishes the topics for each bachelor term. You will find them here once they are published."
      />
    );
  } else {
    const { cycle, eligibility, topicsVisible, topicCount } = state.data;
    const upcoming = cycle.stage === 'upcoming';
    body = (
      <div className="space-y-6">
        {!eligibility.eligible && <Alert variant="notice">{eligibility.reason}</Alert>}
        {eligibility.eligible && upcoming && (
          <Alert variant="notice">The {cycle.term.name} topics open on {formatDeadline(cycle.opensAt)}. Come back then to browse them.</Alert>
        )}
        {topicsVisible && (
          <section aria-labelledby="topics-ready" className="data-card flex flex-wrap items-center justify-between gap-4 sm:p-6">
            <div>
              <h2 id="topics-ready" className="font-serif text-2xl font-semibold text-ink">
                {topicCount} {topicCount === 1 ? 'topic' : 'topics'} for {user?.major} students
              </h2>
              <p className="mt-1 text-muted">Read each topic, see its supervisor and how you did in its recommended courses, or download them all to Excel.</p>
            </div>
            <Link to="/student/bachelor/topics" className={primaryButtonClass}>Browse topics<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
          </section>
        )}
        <RecordSheet>
          <RecordRow label="Dates">
            <CycleTimeline cycle={cycle} />
          </RecordRow>
          <RecordRow label="Bachelor term">
            <p className="text-ink">{cycle.term.name}<span className="text-muted"> · starts {formatDay(cycle.term.termStart)}</span></p>
          </RecordRow>
        </RecordSheet>
      </div>
    );
  }

  return (
    <PageShell title="Bachelor topics" backTo={null} description={state.data?.cycle ? `Choosing your bachelor project topic for ${state.data.cycle.term.name}.` : undefined}>
      {body}
    </PageShell>
  );
}
