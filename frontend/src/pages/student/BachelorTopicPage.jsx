// Sprint 3 B4 (Bachleor.md): one bachelor topic for a student: who supervises it (with emails to ask questions),
// what it is about, its details, the skills it needs, the student's own result in each recommended course,
// and how many students ranked it. Same record-sheet layout as the staff topic page.
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { secondaryButtonClass } from '../../components/ui/oxford';
import { Link, useLocation, useParams } from 'react-router-dom';
import useBackLink from '../../hooks/useBackLink';
import {
  Fact, Facts, Quote, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import Alert from '../../components/ui/Alert';
import { bachelorApi } from '../../api/bachelorApi';
import { majorsText, seatsText, standingText } from '../../constants/bachelor';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const LIST = '/student/bachelor/topics';

function Person({ person }) {
  if (!person) return <span className="text-muted">None</span>;
  return <span>{person.fullName} · <a href={`mailto:${person.email}`} className="text-indigo-600 underline underline-offset-4">{person.email}</a></span>;
}

const STANDING_TONE = { passed: 'text-emerald-800', in_progress: 'text-ink', failed: 'text-maroon', not_taken: 'text-muted' };

export default function BachelorTopicPage() {
  const { id } = useParams();
  // Back to the list as the student left it (search and filters), when they came from it; or to their ranking or proposal.
  const location = useLocation();
  const { backTo, backLabel, backState } = useBackLink(`${LIST}${location.state?.listSearch || ''}`, 'Back to topics');
  const [state, setState] = useState({ data: null, loading: true, error: '', status: null });
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState({ busy: false, ok: '', error: '' });

  useEffect(() => {
    let cancelled = false;
    bachelorApi.studentTopic(id)
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '', status: null }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load the topic.'), status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  if (state.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading the topic…" /></>;
  if (state.error) {
    const final = state.status === 403 || state.status === 404;
    return (
      <ReviewUnavailable
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={state.status === 404 ? 'Topic not available' : final ? 'Topics are not open to you' : 'Could not load the topic'}
        message={state.error}
        onRetry={final ? undefined : () => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }}
      />
    );
  }

  const { topic } = state.data;
  // B6: add this topic to the end of the student's ranking, straight from the topic page.
  const addToRanking = async () => {
    setAdding({ busy: true, ok: '', error: '' });
    try {
      const ranking = await bachelorApi.myRanking();
      if (!ranking.editable) throw new Error(ranking.readOnlyReason);
      if (ranking.ranked.length >= ranking.required) throw new Error(`Your ranking already has ${ranking.required} topics. Remove one on your ranking page first.`);
      const result = await bachelorApi.saveRanking([...ranking.ranked.map((t) => t.id), topic.id]);
      const rank = result.ranking.ranked.findIndex((t) => t.id === topic.id) + 1;
      setState((s) => ({ ...s, data: { ...s.data, topic: { ...s.data.topic, myRank: rank } } }));
      setAdding({ busy: false, ok: `Added to your ranking as choice ${rank}.`, error: '' });
    } catch (err) {
      setAdding({ busy: false, ok: '', error: err.response ? errorMessage(err, 'Could not add the topic.') : err.message });
    }
  };
  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={topic.title}
        meta={[topic.typeLabel, topic.locationLabel, seatsText(topic.capacity)]}
      />
      {topic.reservedForMe && <Alert variant="notice">This is your own accepted proposal: it is reserved for you.</Alert>}
      {!topic.reservedForMe && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {topic.myRank ? (
            <p className="font-semibold text-ink">Choice {topic.myRank} in your ranking.</p>
          ) : (
            <button type="button" onClick={addToRanking} disabled={adding.busy} className={secondaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />{adding.busy ? 'Adding…' : 'Add to my ranking'}</button>
          )}
          <Link to="/student/bachelor/ranking" className="font-semibold text-indigo-600 underline underline-offset-4">Open my ranking</Link>
        </div>
      )}
      {adding.ok && <p role="status" className="font-semibold text-emerald-800">{adding.ok}</p>}
      {adding.error && <Alert>{adding.error}</Alert>}

      <RecordSheet alignTop>
        <RecordRow label="Supervision">
          <Facts>
            <Fact label="Supervisor"><Person person={topic.supervisor} /></Fact>
            <Fact label="Co-supervisor"><Person person={topic.coSupervisor} /></Fact>
          </Facts>
          <p className="text-sm text-muted">Questions about the topic? Email the supervisor.</p>
        </RecordRow>
        <RecordRow label="Description">
          <Quote>{topic.description}</Quote>
        </RecordRow>
        <RecordRow label="Details">
          <Facts>
            <Fact label="Type">{topic.typeLabel}</Fact>
            <Fact label="Location">{topic.locationLabel}</Fact>
            {topic.partner && <Fact label="Partner">{topic.partner}</Fact>}
            <Fact label="Seats">{seatsText(topic.capacity)}</Fact>
            <Fact label="Open to">{majorsText(topic.majors)}</Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Skills">
          {topic.skills.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Skills">
              {topic.skills.map((skill) => <li key={skill} className="rounded-sm border border-rule px-2 py-0.5 text-sm text-ink">{skill}</li>)}
            </ul>
          ) : <p className="text-muted">None listed</p>}
        </RecordRow>
        <RecordRow label="Your courses">
          {topic.recommendedCourses.length ? (
            <div className="record-table-surface overflow-x-auto">
              <table className="record-table max-w-xl">
                <caption className="sr-only">Recommended courses and your result</caption>
                <thead><tr><th scope="col" className="text-left">Recommended course</th><th scope="col" className="text-left">Your result</th></tr></thead>
                <tbody>
                  {topic.recommendedCourses.map((c) => (
                    <tr key={c.id}>
                      <td><span className="font-semibold text-ink">{c.code}</span> <span className="text-muted">{c.name}</span></td>
                      <td className={STANDING_TONE[c.standing.status]}>{standingText(c.standing)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-muted">No recommended courses</p>}
        </RecordRow>
        <RecordRow label="Demand">
          <Facts>
            <Fact label="Ranked first by"><span className="tabular-nums">{topic.demand.firstChoice}</span> {topic.demand.firstChoice === 1 ? 'student' : 'students'}</Fact>
            <Fact label="Ranked by"><span className="tabular-nums">{topic.demand.anywhere}</span> {topic.demand.anywhere === 1 ? 'student' : 'students'}</Fact>
          </Facts>
        </RecordRow>
      </RecordSheet>
      <p><Link to={LIST} className="font-semibold text-indigo-600 underline underline-offset-4">See all topics</Link></p>
    </div>
  );
}
