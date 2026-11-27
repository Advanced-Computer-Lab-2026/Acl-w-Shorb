// Req 110 (view submitted plans and statuses), Req 111 (filter by status, Advisor and submission date),
// Req 112 (search by student ID or Advisor name / GUC email). Drafts are never listed: they are private to their Advisor.
// Same list layout as the other request types (components/requests/RequestList.jsx); opens on Submitted.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import DateField from '../../components/ui/DateField';
import { FilterBar, Pager, RequestTable, ResultLine, StatusFilter } from '../../components/requests/RequestList';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import usePlanReviewList from '../../hooks/usePlanReviewList';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { PLAN_STATUS_LABELS, termLabel } from '../../constants/graduationPlans';
import { PLAN_STATUS_OPTIONS } from '../../constants/requestLists';
import { formatCairoDateTime, hoursLabel } from '../../utils/advising';
import { statusFromParams, chipDate, emptyText } from '../../utils/requestStatus';
import errorMessage from '../../utils/errorMessage';

const DEFAULT_STATUS = 'all'; // opens on All: a decided plan stays in the list with its new status

export default function GraduationPlansReviewPage() {
  const location = useLocation();
  const list = usePlanReviewList({ defaultStatus: DEFAULT_STATUS });
  useAutoRefresh(list.refresh); // no Refresh button: new submissions (R120 notification) show up on their own
  const [flash] = useState(() => location.state?.flash || '');
  const [advisors, setAdvisors] = useState({ options: [], error: '' });
  const [advisorAttempt, setAdvisorAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    graduationPlanApi.advisorOptions({ signal: controller.signal })
      .then((options) => { if (!controller.signal.aborted) setAdvisors({ options, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setAdvisors({ options: [], error: errorMessage(error, 'Could not load the Advisor list.') }); });
    return () => controller.abort();
  }, [advisorAttempt]);

  const get = (key) => list.params.get(key) || '';
  const status = statusFromParams(list.params, 'status', DEFAULT_STATUS);
  const chips = [
    get('from') && { key: 'from', label: `From ${chipDate(get('from'))}`, onRemove: () => list.update('from', '') },
    get('to') && { key: 'to', label: `To ${chipDate(get('to'))}`, onRemove: () => list.update('to', '') },
  ].filter(Boolean);
  const filtered = Boolean(list.search.trim() || get('search') || get('advisor') || chips.length);

  const rows = list.plans.map((plan) => ({
    id: plan.id,
    to: `/coordinator/graduation-plans/${plan.id}`,
    state: { listSearch: location.search },
    student: { name: plan.student.fullName, studentId: plan.student.studentId },
    request: {
      title: `${plan.terms.length} ${plan.terms.length === 1 ? 'term' : 'terms'} · ${hoursLabel(plan.totalHours)}`,
      detail: plan.terms.length ? `${termLabel(plan.terms[0])}${plan.terms.length > 1 ? ` to ${termLabel(plan.terms[plan.terms.length - 1])}` : ''}` : '',
    },
    advisor: plan.advisor?.fullName,
    submitted: <time dateTime={plan.submittedAt}>{formatCairoDateTime(plan.submittedAt)}</time>,
    status: { value: plan.status, label: PLAN_STATUS_LABELS[plan.status] || plan.status },
    openLabel: 'open the graduation plan',
  }));

  return (
    <PageShell
      title="Graduation plans"
      description="Plans Advisors submitted for students who can graduate within a year."
      backTo={null}
    >
      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}
      <FilterBar
        stretch
        status={<StatusFilter label="Plan status" options={PLAN_STATUS_OPTIONS} value={status} onChange={(value) => list.update('status', value)} />}
        search={{ value: list.search, onChange: list.setSearch, placeholder: 'Student ID, Advisor name or email' }}
        advisor={{
          value: get('advisor'),
          onChange: (value) => list.update('advisor', value),
          options: advisors.options.map((advisor) => ({ value: advisor.id, label: `${advisor.fullName} (${advisor.planCount})` })),
          error: advisors.error,
          onRetry: () => setAdvisorAttempt((value) => value + 1),
        }}
        more={<>
          <DateField label="Submitted from" value={get('from')} onChange={(value) => list.update('from', value)} invalid={Boolean(list.dateError)} />
          <DateField label="Submitted to" value={get('to')} onChange={(value) => list.update('to', value)} invalid={Boolean(list.dateError)} />
        </>}
        moreCount={chips.length}
        chips={chips}
        canClear={filtered}
        onClear={list.reset}
        dateError={list.dateError}
      />
      <div className="space-y-3">
        <ResultLine loading={list.loading} count={list.total} noun="plan" hidden={Boolean(list.error || list.dateError)} />
        {!list.dateError && (
          <RequestTable
            caption="Graduation plans, newest submission first. Open a student's name to review the plan."
            rows={rows}
            loading={list.loading}
            error={list.error}
            onRetry={list.refresh}
            requestHeading="Plan"
            widths={['w-[22%]', 'w-[30%]', 'w-[18%]', 'w-[17%]', 'w-[13%]']}
            empty={emptyText(PLAN_STATUS_OPTIONS, status, filtered, 'graduation plans')}
          />
        )}
        <Pager page={list.page} totalPages={list.totalPages} disabled={list.loading} onPage={(page) => list.update('page', String(page))} />
      </div>
    </PageShell>
  );
}
