import TableLoading from '../ui/TableLoading';
// Req 110, 112: submitted and accepted graduation plans as a table; a row (or the student's name) opens the plan.
// Same table pattern as RemovalRequestsTable (Req 65).
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ChevronRight, RefreshCw, RotateCcw, SearchX } from 'lucide-react';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { PlanStatusBadge } from './StatusBadges';
import { termLabel } from '../../constants/graduationPlans';
import { formatCairoDateTime, hoursLabel } from '../../utils/advising';

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider';

const planReviewPath = (plan) => `/coordinator/graduation-plans/${plan.id}`;

export default function PlanReviewTable(props) {
  return <TableLoading loading={Boolean(props.list.loading && !props.list.plans.length && !props.list.error && !props.list.dateError)} initialHeight={400}><PlanReviewTableContents {...props} /></TableLoading>;
}

function PlanReviewTableContents({ list, listSearch, hasFilters }) {
  const navigate = useNavigate();
  const state = { listSearch };

  if (list.dateError) return null;

  if (list.error) {
    return (
      <div role="alert" className="flex flex-col gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-2"><AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" /><p className="text-sm">{list.error}</p></div>
        <Button variant="secondary" icon={RefreshCw} onClick={list.refresh}>Try again</Button>
      </div>
    );
  }
  if (!list.plans.length) {
    return (
      <EmptyState
        icon={SearchX}
        title={hasFilters ? 'No plans match' : 'No submitted graduation plans yet'}
        description={hasFilters ? 'Check the student ID or Advisor, or clear some filters.' : 'Advisors build graduation plans for students in their final year. Submitted plans appear here for your decision.'}
        action={hasFilters ? <Button variant="secondary" icon={RotateCcw} onClick={list.reset}>Clear search and filters</Button> : null}
      />
    );
  }

  return (
    <div className={`relative overflow-x-auto rounded-xl border border-gray-200 bg-white transition-opacity ${list.loading ? 'opacity-60' : ''}`}>
      <table aria-busy={list.loading} className="min-w-full divide-y divide-gray-200">
        <caption className="sr-only">Graduation plans, newest submission first. Select a row to open the plan.</caption>
        <thead className="bg-indigo-900 text-white">
          <tr>
            <th scope="col" className={th}>Student</th>
            <th scope="col" className={`${th} hidden md:table-cell`}>Advisor</th>
            <th scope="col" className={th}>Plan</th>
            <th scope="col" className={`${th} hidden sm:table-cell`}>Status</th>
            <th scope="col" className={`${th} hidden lg:table-cell`}>Submitted</th>
            <th scope="col" className="w-10 px-2"><span className="sr-only">Open plan</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {list.plans.map((plan) => (
            <tr
              key={plan.id}
              onClick={(event) => {
                if (event.target.closest('a') || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
                navigate(planReviewPath(plan), { state });
              }}
              className="group cursor-pointer align-top transition-colors hover:bg-indigo-50/60"
            >
              <td className="min-w-[11rem] px-4 py-4">
                <Link to={planReviewPath(plan)} state={state} className="rounded text-sm font-semibold text-gray-900 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
                  {plan.student.fullName}<span className="sr-only">: open the graduation plan</span>
                </Link>
                <p className="mt-1 text-xs tabular-nums text-gray-500">{plan.student.studentId}</p>
                <div className="mt-2 space-y-1 sm:hidden">
                  <PlanStatusBadge status={plan.status} />
                  <p className="text-xs text-gray-500">{formatCairoDateTime(plan.submittedAt)}</p>
                </div>
              </td>
              <td className="hidden min-w-[12rem] px-4 py-4 md:table-cell">
                <p className="text-sm text-gray-900">{plan.advisor?.fullName || 'Not recorded'}</p>
                {plan.advisor?.email && <p className="mt-1 break-all text-xs text-gray-500">{plan.advisor.email}</p>}
              </td>
              <td className="min-w-[10rem] px-4 py-4">
                <p className="text-sm text-gray-900">{plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {hoursLabel(plan.totalHours)}</p>
                {plan.terms.length > 0 && <p className="mt-1 text-xs text-gray-500">{termLabel(plan.terms[0])}{plan.terms.length > 1 ? ` to ${termLabel(plan.terms[plan.terms.length - 1])}` : ''}</p>}
              </td>
              <td className="hidden px-4 py-4 sm:table-cell"><PlanStatusBadge status={plan.status} /></td>
              <td className="hidden whitespace-nowrap px-4 py-4 text-sm tabular-nums text-gray-600 lg:table-cell">{formatCairoDateTime(plan.submittedAt)}</td>
              <td className="px-2 py-4 text-gray-400 group-hover:text-indigo-600"><ChevronRight aria-hidden="true" className="h-5 w-5" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
