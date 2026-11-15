// Req 106: the plans I created. Drafts are private to me. Opening one goes to the editor (Reqs 103-107).
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GraduationCap, Loader2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import { inputClass, labelClass } from '../../components/offerings/fieldStyles';
import { PlanStatusBadge } from '../../components/graduation/StatusBadges';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import errorMessage from '../../utils/errorMessage';
import { PLAN_STATUS_LABELS, formatDate } from '../../constants/graduationPlans';

const FILTERS = [{ value: '', label: 'All plans' }, ...Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => ({ value, label }))];
const totalHours = (plan) => plan.terms.reduce((sum, t) => sum + t.courses.reduce((n, c) => n + c.creditHours, 0), 0);

export default function GraduationPlansPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [flash] = useState(() => location.state?.flash || '');
  const [status, setStatus] = useState('');
  const [state, setState] = useState({ loading: true, plans: [], error: '' });

  // The message is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  // Loading starts when the filter changes, not inside the effect.
  const changeStatus = (value) => { setState((s) => ({ ...s, loading: true, error: '' })); setStatus(value); };

  useEffect(() => {
    let cancelled = false;
    graduationPlanApi.list(status ? { status } : {})
      .then((plans) => { if (!cancelled) setState({ loading: false, plans, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ loading: false, plans: [], error: errorMessage(err, 'Graduation plans could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [status]);

  const { loading, plans, error } = state;

  return (
    <PageShell
      title="Graduation plans"
      description="Plans you created. Drafts are visible only to you."
      backTo="/advisor"
      backLabel="Back to advisor home"
    >
      <div className="max-w-xs">
        <label htmlFor="plan-status" className={labelClass}>Show</label>
        <select id="plan-status" value={status} onChange={(e) => changeStatus(e.target.value)} className={`${inputClass(false)} mt-1`}>
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>

      <Alert variant="success">{flash}</Alert>
      <Alert>{error}</Alert>

      {loading ? (
        <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading plans"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : plans.length === 0 && !error ? (
        <EmptyState
          icon={GraduationCap}
          title={status ? `No ${PLAN_STATUS_LABELS[status].toLowerCase()} plans` : 'No graduation plans yet'}
          description="Open an advising student and choose Graduation plan to start one."
          action={<Link to="/students" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">Go to advising students</Link>}
        />
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {plans.map((plan) => (
            <li key={plan._id}>
              <Link
                to={`/advisor/graduation-plans/${plan._id}`}
                className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{plan.studentSnapshot?.fullName ?? 'Student'}</p>
                  <p className="text-sm text-gray-500">
                    {plan.studentSnapshot?.studentId ? `${plan.studentSnapshot.studentId} · ` : ''}
                    {plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {totalHours(plan)} credit hours · updated {formatDate(plan.updatedAt)}
                  </p>
                </div>
                <PlanStatusBadge status={plan.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
