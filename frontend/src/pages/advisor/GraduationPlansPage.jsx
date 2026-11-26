// Req 106: the plans I created. Drafts are private to me. Opening one goes to the editor (Reqs 103-107).
// Same list layout as the request lists (components/requests/RequestList.jsx): filters, a ruled table, pages.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { FilterBar, Pager, ResultLine, StatusFilter, StatusText } from '../../components/requests/RequestList';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import errorMessage from '../../utils/errorMessage';
import { PLAN_STATUS_LABELS, formatDate, termLabel } from '../../constants/graduationPlans';

const FILTERS = [{ value: '', label: 'All plans' }, ...Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => ({ value, label }))];
const PAGE_SIZE = 25;
const totalHours = (plan) => plan.terms.reduce((sum, t) => sum + t.courses.reduce((n, c) => n + c.creditHours, 0), 0);
const termRange = (terms) => (terms.length ? `${termLabel(terms[0])}${terms.length > 1 ? ` to ${termLabel(terms[terms.length - 1])}` : ''}` : '');

const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

export default function GraduationPlansPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [flash] = useState(() => location.state?.flash || '');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, plans: [], error: '' });

  // The message is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  // Loading starts when the filter changes, not inside the effect.
  const changeStatus = (value) => { setState((s) => ({ ...s, loading: true, error: '' })); setStatus(value); setPage(1); };
  const reload = () => { setState((s) => ({ ...s, loading: true, error: '' })); setRevision((n) => n + 1); };

  useEffect(() => {
    let cancelled = false;
    graduationPlanApi.list(status ? { status } : {})
      .then((plans) => { if (!cancelled) setState({ loading: false, plans, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ loading: false, plans: [], error: errorMessage(err, 'Graduation plans could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [status, revision]);

  const { loading, plans, error } = state;
  // Search by student name or GUC ID, on the plans already loaded (an Advisor has a handful of plans).
  const query = search.trim().toLowerCase();
  const matches = query
    ? plans.filter((p) => [p.studentSnapshot?.fullName, p.studentSnapshot?.studentId].some((v) => v?.toLowerCase().includes(query)))
    : plans;
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const visible = matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const filtered = Boolean(query || status);

  const empty = query
    ? 'No plans match your search.'
    : status ? `No ${PLAN_STATUS_LABELS[status].toLowerCase()} plans.` : 'No graduation plans yet.';

  return (
    <PageShell
      title="Graduation plans"
      description="Plans you created. Drafts are visible only to you. To start a plan, open an advising student and choose Graduation plan."
      backTo="/advisor"
      backLabel="Back to advisor home"
      actions={<>
        <button type="button" onClick={reload} disabled={loading} className={textLinkClass}>Refresh</button>
        <Link to="/students" className={primaryButtonClass}>Create a graduation plan</Link>
      </>}
    >
      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}
      <FilterBar
        label="Filter graduation plans"
        status={<StatusFilter label="Plan status" options={FILTERS} value={status} onChange={changeStatus} />}
        search={{ label: 'Search', value: search, onChange: (value) => { setSearch(value); setPage(1); }, placeholder: 'Student name or ID' }}
        canClear={filtered}
        onClear={() => { setSearch(''); setPage(1); if (status) changeStatus(''); }}
      />

      <div className="space-y-3">
        <ResultLine loading={loading} count={matches.length} noun="plan" hidden={Boolean(error)} />
        {error ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
            <p className="font-semibold text-maroon">{error}</p>
            <button type="button" onClick={reload} className={textLinkClass}>Try again</button>
          </div>
        ) : loading && !plans.length ? (
          <div role="status" aria-label="Loading plans" className="space-y-px border-t-2 border-indigo-600">
            {[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-white/60 motion-safe:animate-pulse" />)}
          </div>
        ) : (
          <div className={`relative overflow-x-auto transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <table aria-busy={loading} className="w-full min-w-[40rem] border-t-2 border-indigo-600 text-[15px]">
              <caption className="sr-only">Your graduation plans. Open a student's name to open the plan.</caption>
              <thead>
                <tr className="border-b border-[#75818a]">
                  <th scope="col" className={th}>Student</th>
                  <th scope="col" className={th}>Plan</th>
                  <th scope="col" className={th}>Updated</th>
                  <th scope="col" className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {!visible.length ? (
                  <tr className="border-b border-rule">
                    <td colSpan={4} className={`${td} text-muted`}>
                      {empty}
                      {!filtered && (
                        <span className="mt-1 block">
                          Open an advising student and choose Graduation plan to start one.{' '}
                          <Link to="/students" className={textLinkClass}>Go to advising students</Link>
                        </span>
                      )}
                    </td>
                  </tr>
                ) : visible.map((plan) => (
                  <tr key={plan._id} className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
                    <td className={`${td} min-w-[11rem]`}>
                      {/* The name link stretches over the whole row, so the row opens the plan. */}
                      <Link
                        to={`/advisor/graduation-plans/${plan._id}`}
                        className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600"
                      >
                        {plan.studentSnapshot?.fullName ?? 'Student'}<span className="sr-only">: open the graduation plan</span>
                      </Link>
                      <span className="mt-0.5 block text-sm tabular-nums text-muted">{plan.studentSnapshot?.studentId || 'ID not recorded'}</span>
                    </td>
                    <td className={`${td} min-w-[12rem]`}>
                      <span className="block tabular-nums text-ink">{plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {totalHours(plan)} credit hours</span>
                      {plan.terms.length > 0 && <span className="mt-0.5 block text-sm text-muted">{termRange(plan.terms)}</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>
                      {plan.updatedAt ? <time dateTime={plan.updatedAt}>{formatDate(plan.updatedAt)}</time> : formatDate(plan.updatedAt)}
                    </td>
                    <td className={td}><StatusText status={plan.status} label={PLAN_STATUS_LABELS[plan.status] ?? plan.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={current} totalPages={totalPages} disabled={loading} onPage={setPage} />
      </div>
    </PageShell>
  );
}
