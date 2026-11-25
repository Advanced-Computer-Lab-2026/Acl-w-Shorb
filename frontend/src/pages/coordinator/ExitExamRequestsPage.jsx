// Req 109: exit-exam requests from Advisors for students with one remaining failed course.
// Same list layout as the other request types (components/requests/RequestList.jsx); a row opens the request page
// (ExitExamRequestDetailPage) where the Coordinator decides. Opens on Pending.
// The server filters by status only, so search and the Advisor filter work on the loaded list.
import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import { textLinkClass } from '../../components/ui/oxford';
import { FilterBar, RequestTable, ResultLine, StatusFilter } from '../../components/requests/RequestList';
import { exitExamApi } from '../../api/exitExamApi';
import { JUSTIFICATION_LABELS } from '../../constants/graduationPlans';
import { DECISION_STATUS_OPTIONS, STATUS_TEXT } from '../../constants/requestLists';
import { formatCairoDateTime } from '../../utils/advising';
import { listQuery, statusFromParams, emptyText } from '../../utils/requestStatus';
import errorMessage from '../../utils/errorMessage';

const DEFAULT_STATUS = 'pending';

export default function ExitExamRequestsPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState({ key: null, requests: [], error: '' });
  const query = listQuery(params, 'status', DEFAULT_STATUS);
  const key = `${query.status || 'all'}:${reload}`;

  useEffect(() => {
    let cancelled = false;
    exitExamApi.listAll(query.status ? { status: query.status } : {})
      .then((requests) => { if (!cancelled) setResult({ key, requests, error: '' }); })
      .catch((err) => { if (!cancelled) setResult({ key, requests: [], error: errorMessage(err, 'Exit-exam requests could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [key, query.status]);

  const loading = result.key !== key;
  const get = (name) => params.get(name) || '';
  const setFilter = (name, value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(name, value); else next.delete(name);
    return next;
  }, { replace: true });

  const status = statusFromParams(params, 'status', DEFAULT_STATUS);
  const search = get('search').trim().toLowerCase();
  const advisorFilter = get('advisor');
  const advisors = [...new Map(result.requests.filter((r) => r.requestedBy?.fullName).map((r) => [r.requestedBy.fullName, r.requestedBy.fullName])).keys()].sort();
  const visible = result.requests.filter((request) => (
    (!advisorFilter || request.requestedBy?.fullName === advisorFilter)
    && (!search || [request.studentSnapshot?.studentId, request.studentSnapshot?.fullName, request.courseCode].some((value) => String(value || '').toLowerCase().includes(search)))
  ));
  const filtered = Boolean(search || advisorFilter);

  const rows = visible.map((request) => ({
    id: request._id,
    to: `/coordinator/exit-exams/${request._id}`,
    state: { listSearch: location.search },
    student: { name: request.studentSnapshot?.fullName || 'Student', studentId: request.studentSnapshot?.studentId },
    request: { title: `Exit exam for ${request.courseCode}`, detail: JUSTIFICATION_LABELS[request.justification] || request.justification },
    advisor: request.requestedBy?.fullName,
    submitted: <time dateTime={request.createdAt}>{formatCairoDateTime(request.createdAt)}</time>,
    status: { value: request.decision.status, label: STATUS_TEXT[request.decision.status] || request.decision.status },
    openLabel: `open the ${request.courseCode} exit-exam request`,
  }));

  return (
    <PageShell
      title="Exit-exam requests"
      description="Requests from advisors for students with one remaining failed course."
      backTo="/coordinator"
      backLabel="Back to dashboard"
      actions={<button type="button" onClick={() => setReload((n) => n + 1)} disabled={loading} className={textLinkClass}>Refresh</button>}
    >
      <FilterBar
        status={<StatusFilter label="Request status" options={DECISION_STATUS_OPTIONS} value={status} onChange={(value) => setFilter('status', value)} />}
        search={{ value: get('search'), onChange: (value) => setFilter('search', value), placeholder: 'Student ID, name or course code' }}
        advisor={{ value: advisorFilter, onChange: (value) => setFilter('advisor', value), options: advisors.map((name) => ({ value: name, label: name })) }}
        canClear={filtered}
        onClear={() => setParams(get('status') ? { status: get('status') } : {}, { replace: true })}
      />
      <div className="space-y-3">
        <ResultLine loading={loading} count={visible.length} hidden={Boolean(result.error)} />
        <RequestTable
          caption="Exit-exam requests, newest first. Open a student's name to review the request."
          rows={loading ? [] : rows}
          loading={loading}
          error={result.error}
          onRetry={() => setReload((n) => n + 1)}
          empty={emptyText(DECISION_STATUS_OPTIONS, status, filtered, 'exit-exam requests')}
        />
      </div>
    </PageShell>
  );
}
