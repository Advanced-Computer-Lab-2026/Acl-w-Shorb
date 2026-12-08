// Sprint 3 B7 (Bachleor.md): the Coordinator previews the assignment as it would run now (nothing is saved): the
// counts, how full each topic is, each supervisor's students, and every student's result. From here "Release now"
// (after the ranking deadline, no pending proposals) runs the same assignment for real and notifies everyone.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Send } from 'lucide-react';
import { ReviewHeader, ReviewLoading, ReviewUnavailable } from '../../components/requests/RequestReview';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { TextField } from '../../components/ui/FormFields';
import StatTiles from '../../components/bachelor/StatTiles';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { assignmentTiles, cyclePath, gpaText } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

export default function BachelorPreviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState({ open: false, busy: false, error: '' });

  useEffect(() => {
    let cancelled = false;
    bachelorApi.preview(id)
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not build the preview.') }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (state.data?.rows || []).filter((r) => !q || [r.student.fullName, r.student.studentId, r.topic?.title].some((x) => x && x.toLowerCase().includes(q)));
  }, [state.data, query]);

  const back = { backTo: cyclePath(id), backLabel: 'Back to the cycle' };
  if (state.loading) return <><ReviewHeader {...back} /><ReviewLoading label="Running the assignment (nothing is saved)…" /></>;
  if (state.error) return <ReviewUnavailable {...back} title="Could not build the preview" message={state.error} onRetry={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} />;

  const { data } = state;
  const release = async () => {
    setConfirm((c) => ({ ...c, busy: true, error: '' }));
    try {
      const result = await bachelorApi.release(id);
      navigate(`/bachelor/cycles/${id}/results`, { state: { flash: result.message } });
    } catch (err) {
      setConfirm({ open: true, busy: false, error: errorMessage(err, 'The topics could not be released.') });
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        {...back}
        title="Assignment preview"
        meta={[data.termName, 'Nothing is saved', `Release date ${formatDeadline(data.releaseAt)}`]}
        actions={(
          <button type="button" onClick={() => setConfirm({ open: true, busy: false, error: '' })} disabled={Boolean(data.releaseProblem)} className={primaryButtonClass}>
            <Send aria-hidden="true" className="h-4 w-4" />Release now
          </button>
        )}
      />
      <Alert variant={data.releaseProblem ? 'warning' : 'notice'}>
        {data.releaseProblem
          ? <>Release now isn&apos;t possible yet: {data.releaseProblem} {data.pendingProposals > 0 && <Link to={`/bachelor/cycles/${id}/proposals`} className="font-semibold text-indigo-600 underline underline-offset-4">Review proposals</Link>}</>
          : 'This is what students would get if the topics were released now. Fix problems first, e.g. add topics or raise capacity where students have no topic.'}
      </Alert>
      <StatTiles label="Preview counts" items={assignmentTiles(data.stats)} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="fill" className="data-card record-table-surface">
          <h2 id="fill" className="mb-3 font-serif text-xl font-semibold text-ink">Topics</h2>
          <div className="relative max-h-[28rem] overflow-auto" role="region" aria-label="How full each topic is" tabIndex={0}>
            <table className="record-table">
              <thead><tr><th scope="col">Topic</th><th scope="col" className="data-end">Seats taken</th></tr></thead>
              <tbody>
                {data.topics.map((t) => (
                  <tr key={t.id}>
                    <td><span className="block text-ink">{t.title}</span><span className="text-sm text-muted">{t.supervisor}{t.source === 'proposal' ? ' · student proposal' : ''}</span></td>
                    <td className={`data-end tabular-nums ${t.assigned === 0 ? 'text-muted' : 'text-ink'}`}>{t.assigned} of {t.capacity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="sups" className="data-card record-table-surface">
          <h2 id="sups" className="mb-3 font-serif text-xl font-semibold text-ink">Supervisors</h2>
          <table className="record-table">
            <thead><tr><th scope="col">Supervisor</th><th scope="col" className="data-end">Students</th></tr></thead>
            <tbody>{data.supervisors.map((s) => <tr key={s.fullName}><td>{s.fullName}</td><td className="data-end tabular-nums">{s.students}</td></tr>)}</tbody>
          </table>
        </section>
      </div>

      <section aria-labelledby="students" className="data-card record-table-surface space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="students" className="font-serif text-xl font-semibold text-ink">Students</h2>
          <div className="w-full max-w-sm"><TextField appearance="filter" type="search" label="Search" value={query} onChange={setQuery} placeholder="Name, ID or topic" /></div>
        </div>
        <div className="relative overflow-x-auto" role="region" aria-label="Every student's result" tabIndex={0}>
          <table className="record-table min-w-[44rem]">
            <thead><tr><th scope="col">Student</th><th scope="col">Topic</th><th scope="col">How</th><th scope="col" className="data-end">GPA</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.student.id}>
                  <td><span className="block font-semibold text-ink">{r.student.fullName}</span><span className="text-sm tabular-nums text-muted">{r.student.studentId} · {r.student.major}</span></td>
                  <td>{r.topic ? <><span className="block text-ink">{r.topic.title}</span><span className="text-sm text-muted">{r.topic.supervisor}</span></> : <span className="font-semibold text-maroon">No topic</span>}</td>
                  <td className="text-ink">{r.matchLabel}{r.rankReceived ? ` (choice ${r.rankReceived})` : ''}</td>
                  <td className="data-end tabular-nums">{gpaText(r.gpaUsed)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={4} className="text-muted">No students match.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <p><Link to={cyclePath(id)} className={textLinkClass}>Back to the cycle</Link></p>

      <ConfirmDialog
        open={confirm.open}
        title={`Release the ${data.termName} topics now?`}
        confirmLabel="Release now"
        confirmVariant="primary"
        icon={Send}
        loading={confirm.busy}
        error={confirm.error}
        onConfirm={release}
        onCancel={() => setConfirm({ open: false, busy: false, error: '' })}
      >
        <p>{data.stats.assigned} of {data.stats.students} students get a topic ({data.stats.firstChoice} their first choice){data.stats.unassigned ? `; ${data.stats.unassigned} will need one assigned by hand` : ''}.</p>
        <p className="mt-2">Every student and the Advisors of advising students are notified. This can&apos;t be undone, but you can change single assignments afterwards.</p>
      </ConfirmDialog>
    </div>
  );
}
