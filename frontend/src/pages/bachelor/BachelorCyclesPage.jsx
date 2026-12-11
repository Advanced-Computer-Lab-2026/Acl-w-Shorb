// Sprint 3 B1 (Bachleor.md): every bachelor cycle, one per bachelor term. The Coordinator creates the next
// term's cycle here; the Administrator reads the list to reach each cycle's topics.
// Laid out like Academic terms: serif title with the action, then the table card; a cycle opens its own page.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import TransientStatus from '../../components/ui/TransientStatus';
import StatusWord from '../../components/bachelor/StatusWord';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useAuth from '../../context/useAuth';
import useFlash from '../../hooks/useFlash';
import { ROLES } from '../../constants/roles';
import { cyclePath } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

export default function BachelorCyclesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const coordinator = user?.role === ROLES.COORDINATOR;
  const [flash, setFlash] = useFlash();
  const [state, setState] = useState({ cycles: [], options: null, loading: true, error: '' });

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([bachelorApi.listCycles(), coordinator ? bachelorApi.options() : null])
      .then(([cycles, options]) => { if (!cancelled) setState({ cycles, options, loading: false, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ cycles: [], options: null, loading: false, error: errorMessage(err, 'Could not load the bachelor cycles.') }); });
    return () => { cancelled = true; };
  }, [coordinator, attempt]);
  const load = () => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1); };

  const next = state.options?.nextTerm;
  const canCreate = coordinator && next && !next.hasCycle;
  const newCycle = () => navigate('/bachelor/cycles/new');

  let body;
  if (state.loading) body = <p role="status" className="text-muted">Loading bachelor cycles…</p>;
  else if (state.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}
        <button type="button" onClick={load} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!state.cycles.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No bachelor cycles yet.
        {canCreate
          ? <button type="button" onClick={newCycle} className={textLinkClass}>Create the {next.name} cycle</button>
          : !coordinator && <span>The Coordinator creates one for each bachelor term.</span>}
      </p>
    );
  } else {
    body = (
      <div className="data-card record-table-surface">
        <p className="mb-3 text-sm text-muted">{state.cycles.length} {state.cycles.length === 1 ? 'cycle' : 'cycles'}</p>
        <div className="relative overflow-x-auto" role="region" aria-label="Bachelor cycles" tabIndex={0}>
          <table className="record-table min-w-[48rem]">
            <caption className="sr-only">Bachelor cycles</caption>
            <thead>
              <tr>
                <th scope="col">Bachelor term</th>
                <th scope="col">Stage</th>
                <th scope="col" className="data-center">Open topics</th>
                <th scope="col">Ranking deadline</th>
                <th scope="col">Release</th>
              </tr>
            </thead>
            <tbody>
              {state.cycles.map((c) => (
                <tr key={c.id} className="data-row-link relative">
                  <th scope="row" className="!font-normal">
                    <Link
                      to={cyclePath(c.id)}
                      className="font-semibold text-indigo-600 after:absolute after:inset-0 after:content-[''] hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600"
                    >
                      {c.term.name}
                    </Link>
                  </th>
                  <td><StatusWord status={c.stage} label={c.stageLabel} /></td>
                  <td className="data-center tabular-nums">{c.counts?.topics?.open ?? 0}</td>
                  <td className="whitespace-nowrap tabular-nums">{formatDeadline(c.rankingDeadline)}</td>
                  <td className="whitespace-nowrap tabular-nums">{c.releasedAt ? `Released ${formatDeadline(c.releasedAt)}` : formatDeadline(c.releaseAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bachelor topics"
        actions={canCreate && (
          <button type="button" onClick={newCycle} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New cycle for {next.name}</button>
        )}
      />
      <p className="max-w-prose text-muted">
        Each cycle holds the topics for one bachelor term and the dates students work to.
      </p>
      {coordinator && !state.loading && !state.error && !next && (
        <p className="text-[#9a6700]">There is no upcoming Winter or Spring term yet. The Administrator must create it before you can plan its bachelor topics.</p>
      )}
      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
      {body}
    </div>
  );
}
