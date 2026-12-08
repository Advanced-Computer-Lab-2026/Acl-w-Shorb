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
import { StatusText } from '../../components/requests/RequestList';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useAuth from '../../context/useAuth';
import { formatDay, formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

function SummaryCard({ id, title, children, action }) {
  return (
    <section aria-labelledby={id} className="data-card flex flex-col justify-between gap-4 sm:p-6">
      <div>
        <h2 id={id} className="font-serif text-xl font-semibold text-ink">{title}</h2>
        <div className="mt-1 text-muted">{children}</div>
      </div>
      {action && <div className="self-start">{action}</div>}
    </section>
  );
}

// B6: how far the ranking is and what to do next.
function RankingSummary({ ranking }) {
  if (!ranking) return null;
  if (ranking.acceptedProposal) {
    return <SummaryCard id="ranking-summary" title="Your ranking">Your proposal was accepted, so you don't need to rank.</SummaryCard>;
  }
  const n = ranking.ranked.length;
  return (
    <SummaryCard
      id="ranking-summary"
      title="Your ranking"
      action={<Link to="/student/bachelor/ranking" className={ranking.editable ? primaryButtonClass : textLinkClass}>{ranking.editable ? (n ? 'Edit my ranking' : 'Rank topics') : 'View my ranking'}</Link>}
    >
      <p className={`font-semibold ${ranking.complete ? 'text-emerald-800' : 'text-[#9a6700]'}`}>{n} of {ranking.required} ranked · {ranking.complete ? 'Complete' : 'Incomplete'}</p>
      <p>{ranking.editable ? `You can change it until ${formatDeadline(ranking.cycle.rankingDeadline)}.` : ranking.readOnlyReason}</p>
    </SummaryCard>
  );
}

// B5: the student's proposal, or the invitation to propose one.
function ProposalSummary({ proposals }) {
  if (!proposals) return null;
  const current = proposals.proposals.find((p) => p.status === 'pending' || p.status === 'accepted');
  const latest = current || proposals.proposals[0];
  let text = proposals.canSubmit ? `Have your own idea? Propose it before ${formatDeadline(proposals.cycle.proposalDeadline)}.` : proposals.cannotSubmit;
  if (latest) {
    text = {
      pending: `"${latest.title}" is waiting for the Coordinator.`,
      accepted: `"${latest.title}" was accepted and is reserved for you.`,
      rejected: `"${latest.title}" was rejected.${proposals.canSubmit ? ' You can propose another idea.' : ''}`,
      withdrawn: `You withdrew "${latest.title}".${proposals.canSubmit ? ' You can propose another idea.' : ''}`,
      revoked: `"${latest.title}" is no longer reserved for you.`,
    }[latest.status];
  }
  return (
    <SummaryCard
      id="proposal-summary"
      title="Your proposal"
      action={<Link to="/student/bachelor/proposal" className={proposals.canSubmit && !latest ? primaryButtonClass : textLinkClass}>{latest ? 'Open my proposal' : 'Propose a topic'}</Link>}
    >
      {latest && <p className="font-semibold"><StatusText status={latest.status} label={latest.statusLabel} /></p>}
      <p>{text}</p>
    </SummaryCard>
  );
}

export default function BachelorPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    bachelorApi.studentCycle()
      .then(async (data) => {
        // B5, B6: the proposal and ranking summaries, once topics are open to the student. A failure here only hides them.
        // B7: the assigned topic (or the release date) once the cycle is past the ranking deadline.
        const extra = data.topicsVisible
          ? await Promise.allSettled([bachelorApi.myProposals(), bachelorApi.myRanking(), bachelorApi.myAssignment()])
          : [];
        const [proposals, ranking, assignment] = extra.map((r) => (r.status === 'fulfilled' ? r.value : null));
        if (!cancelled) setState({ data: { ...data, proposals, ranking, assignment }, loading: false, error: '' });
      })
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
    const { cycle, eligibility, topicsVisible, topicCount, assignment } = state.data;
    const upcoming = cycle.stage === 'upcoming';
    const released = cycle.stage === 'released';
    body = (
      <div className="space-y-6">
        {released && assignment?.assignment?.topic && (
          <section aria-labelledby="my-topic" className="data-card flex flex-wrap items-center justify-between gap-4 border-l-2 border-emerald-700 sm:p-6">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.08em] text-emerald-800">Your bachelor topic</p>
              <h2 id="my-topic" className="font-serif text-2xl font-semibold text-ink">{assignment.assignment.topic.title}</h2>
              <p className="mt-1 text-muted">{assignment.assignment.topic.supervisor?.fullName} · {assignment.assignment.matchText}</p>
            </div>
            <Link to="/student/bachelor/my-topic" className={primaryButtonClass}>Open my topic<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
          </section>
        )}
        {released && assignment && !assignment.assignment?.topic && eligibility.eligible && (
          <Alert variant="notice">{assignment.assignment ? assignment.assignment.matchText : 'You have no topic yet.'} You will get a notification when it is assigned.</Alert>
        )}
        {!released && assignment?.delayed && (
          <Alert variant="notice">Results are delayed: the Coordinator is still deciding on some topic proposals. You will get a notification when topics are released.</Alert>
        )}
        {!released && !assignment?.delayed && cycle.stage === 'closed' && (
          <Alert variant="notice">Rankings are closed. Your topic will be announced on {formatDeadline(cycle.releaseAt)}.</Alert>
        )}
        {!eligibility.eligible && <Alert variant="notice">{eligibility.reason}</Alert>}
        {eligibility.eligible && upcoming && (
          <Alert variant="notice">The {cycle.term.name} topics open on {formatDeadline(cycle.opensAt)}. Come back then to browse them.</Alert>
        )}
        {topicsVisible && !released && (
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
        {topicsVisible && !released && (state.data.proposals || state.data.ranking) && (
          <div className="grid gap-6 md:grid-cols-2">
            <RankingSummary ranking={state.data.ranking} />
            <ProposalSummary proposals={state.data.proposals} />
          </div>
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
    <PageShell title="Bachelor topics" backTo={null} description={state.data?.cycle ? `${state.data.cycle.stage === 'released' ? 'Your' : 'Choosing your'} bachelor project topic for ${state.data.cycle.term.name}.` : undefined}>
      {body}
    </PageShell>
  );
}
