import TableLoading from '../../components/ui/TableLoading';
// Req 106: the plans I created. Drafts are private to me. Opening one goes to the editor (Reqs 103-107).
// Laid out like the course catalogue: serif title with the actions, the filter bar, then the table card.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import FilterBar from '../../components/ui/FilterBar';
import RecordPagination from '../../components/ui/RecordPagination';
import { SelectField, TextField } from '../../components/ui/FormFields';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { StatusText } from '../../components/requests/RequestList';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import { PLAN_STATUS_LABELS, formatDate, termLabel } from '../../constants/graduationPlans';

const STATUS_OPTIONS = Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => ({ value, label }));
const PAGE_SIZE = 10; // UI.md: record lists show 10 rows a page
const NEW_PLAN = '/advisor/graduation-plans/new'; // choose the student there, then the plan opens
const totalHours = (plan) => plan.terms.reduce((sum, t) => sum + t.courses.reduce((n, c) => n + c.creditHours, 0), 0);
const termRange = (terms) => (terms.length ? `${termLabel(terms[0])}${terms.length > 1 ? ` to ${termLabel(terms[terms.length - 1])}` : ''}` : '');

export default function GraduationPlansPage() {
  const { user } = useAuth();
  // An Advisor removed from the advising system can still open their plans, but not start one.
  const canPlan = canWorkInAdvising(user);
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
  const clearFilters = () => { setSearch(''); setPage(1); if (status) changeStatus(''); };

  const empty = query
    ? 'No plans match your search.'
    : status ? `No ${PLAN_STATUS_LABELS[status].toLowerCase()} plans.` : 'No graduation plans yet.';

  let content;
  if (error) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {error}
        <button type="button" onClick={reload} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (loading && !plans.length) {
    content = null;
  } else if (!visible.length) {
    content = (
      // Like the catalogue's "The catalogue is empty. Add the first course".
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        {empty}
        {filtered
          ? <button type="button" onClick={clearFilters} className={textLinkClass}>Clear filters</button>
          : canPlan && <Link to={NEW_PLAN} className={textLinkClass}>Start the first plan</Link>}
      </p>
    );
  } else {
    content = (
      <div aria-busy={loading} className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <p aria-live="polite" className="mb-3 text-sm text-muted">{matches.length} {matches.length === 1 ? 'plan' : 'plans'}</p>
        <div className="relative overflow-x-auto" role="region" aria-label="Your graduation plans" tabIndex={0}>
          <table className="record-table min-w-[40rem]">
            <caption className="sr-only">Your graduation plans. Open a student&apos;s name to open the plan.</caption>
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Plan</th>
                <th scope="col">Updated</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((plan) => {
                const to = `/advisor/graduation-plans/${plan._id}`;
                return (
                  <tr key={plan._id} className="data-row-link" onClick={() => navigate(to)}>
                    <th scope="row" className="min-w-[11rem] !font-normal">
                      <Link
                        to={to}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                      >
                        {plan.studentSnapshot?.fullName ?? 'Student'}<span className="sr-only">: open the graduation plan</span>
                      </Link>
                      <span className="block text-sm tabular-nums text-muted">{plan.studentSnapshot?.studentId || 'ID not recorded'}</span>
                    </th>
                    <td className="min-w-[12rem]">
                      <span className="block tabular-nums text-ink">{plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {totalHours(plan)} credit hours</span>
                      {plan.terms.length > 0 && <span className="block text-sm text-muted">{termRange(plan.terms)}</span>}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      {plan.updatedAt ? <time dateTime={plan.updatedAt}>{formatDate(plan.updatedAt)}</time> : formatDate(plan.updatedAt)}
                    </td>
                    <td><StatusText status={plan.status} label={PLAN_STATUS_LABELS[plan.status] ?? plan.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && <RecordPagination label="Graduation plan pages" pageIndex={current - 1} pageCount={totalPages} onPageChange={(index) => setPage(index + 1)} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Like the course catalogue: title and its one action; a plan starts from the student's record. */}
      <PageHeader
        title="Graduation plans"
        actions={canPlan && <Link to={NEW_PLAN} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New plan</Link>}
      />

      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}

      <FilterBar
        label="Filter graduation plans"
        search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Student name or ID" />}
        onClear={filtered ? clearFilters : undefined}
      >
        <SelectField appearance="filter" label="Plan status" value={status} onChange={changeStatus} options={STATUS_OPTIONS} placeholder="All plans" />
      </FilterBar>

      <TableLoading loading={loading && !plans.length} initialHeight={400}>{content}</TableLoading>
    </div>
  );
}
