// Sprint 3 B7 (Bachleor.md): the student's bachelor topic after release: the topic, how they got it ("Your choice
// number 3", "Your accepted proposal", …), and the supervisor's contacts. Before release: the release date (or that
// it is delayed). Other students' GPAs are never shown.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import { Fact, Facts, Quote, RecordRow, RecordSheet } from '../../components/requests/RequestReview';
import { textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

function Person({ person }) {
  if (!person) return <span className="text-muted">None</span>;
  return <span>{person.fullName} · <a href={`mailto:${person.email}`} className="text-indigo-600 underline underline-offset-4">{person.email}</a></span>;
}

export default function BachelorMyTopicPage() {
  const [state, setState] = useState({ data: null, loading: true, error: '', status: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    bachelorApi.myAssignment()
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '', status: null }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load your topic.'), status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const shell = (children) => <PageShell title="My bachelor topic" backTo="/student/bachelor" backLabel="Back to bachelor topics">{children}</PageShell>;
  if (state.loading) return shell(<p role="status" className="text-muted">Loading…</p>);
  if (state.error) {
    return shell(state.status === 404 ? <Alert variant="notice">{state.error}</Alert> : (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}
        <button type="button" onClick={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </p>
    ));
  }
  const { data } = state;
  if (!data.released) {
    return shell(
      <div className="space-y-4">
        <Alert variant="notice">
          {data.delayed
            ? 'Results are delayed: the Coordinator is still deciding on some topic proposals. You will get a notification as soon as topics are released.'
            : `Your topic will be announced on ${formatDeadline(data.cycle.releaseAt)}. You will get a notification.`}
        </Alert>
        <p><Link to="/student/bachelor/ranking" className={textLinkClass}>Check my ranking</Link></p>
      </div>,
    );
  }
  const { assignment } = data;
  if (!assignment?.topic) {
    return shell(<Alert variant="notice">{assignment ? assignment.matchText : 'You did not take part in this cycle.'} If you have questions, contact the Coordinator.</Alert>);
  }
  const t = assignment.topic;
  return shell(
    <div className="space-y-6">
      <section aria-labelledby="your-topic" className="border-l-2 border-emerald-700 pl-4">
        <p className="text-sm font-semibold uppercase tracking-[0.08em] text-emerald-800">{data.cycle.term.name} bachelor topic</p>
        <h2 id="your-topic" className="font-serif text-3xl font-semibold text-ink">{t.title}</h2>
        <p className="mt-1 text-ink">{assignment.matchText}</p>
      </section>
      <RecordSheet alignTop>
        <RecordRow label="Supervision">
          <Facts>
            <Fact label="Supervisor"><Person person={t.supervisor} /></Fact>
            <Fact label="Co-supervisor"><Person person={t.coSupervisor} /></Fact>
          </Facts>
          <p className="text-sm text-muted">Contact your supervisor to plan your first meeting.</p>
        </RecordRow>
        <RecordRow label="Description"><Quote>{t.description}</Quote></RecordRow>
        <RecordRow label="Details">
          <Facts>
            <Fact label="Type">{t.typeLabel}</Fact>
            <Fact label="Location">{t.locationLabel}</Fact>
            {t.partner && <Fact label="Partner">{t.partner}</Fact>}
            {t.skills.length > 0 && <Fact label="Skills">{t.skills.join(', ')}</Fact>}
          </Facts>
        </RecordRow>
      </RecordSheet>
      <p><Link to="/student/bachelor" className={textLinkClass}>Back to bachelor topics</Link></p>
    </div>,
  );
}
