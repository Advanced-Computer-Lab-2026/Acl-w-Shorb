// Req 65 (list), Req 66 (search by student ID or GUC email, course code, Advisor name or GUC email),
// Req 67 (filter by Advisor, status and submission date). Dates are Cairo calendar days, as on the server.
// Same list layout as the other request types (components/requests/RequestList.jsx); opens on Pending.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import DateField from '../../components/ui/DateField';
import { FilterBar, Pager, RequestTable, ResultLine, StatusFilter } from '../../components/requests/RequestList';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import useRemovalRequests from '../../hooks/useRemovalRequests';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { REMOVAL_STATUS_LABELS } from '../../constants/mandatoryRemovals';
import { DECISION_STATUS_OPTIONS } from '../../constants/requestLists';
import { labelFor } from '../../constants/student';
import { formatCairoDateTime, hoursLabel } from '../../utils/advising';
import { statusFromParams, chipDate, emptyText } from '../../utils/requestStatus';
import errorMessage from '../../utils/errorMessage';

const DEFAULT_STATUS = 'all'; // opens on All: a decided request stays in the list with its new status

export default function MandatoryRemovalRequestsPage() {
  const location = useLocation();
  const list = useRemovalRequests({ defaultStatus: DEFAULT_STATUS });
  useAutoRefresh(list.refresh); // no Refresh button: new requests (R120 notification) show up on their own
  const [advisors, setAdvisors] = useState({ options: [], error: '' });
  const [advisorAttempt, setAdvisorAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    mandatoryRemovalApi.advisorOptions({ signal: controller.signal })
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

  const rows = list.requests.map((request) => ({
    id: request.id,
    to: `/coordinator/mandatory-removal-requests/${request.id}`,
    state: { listSearch: location.search },
    student: { name: request.student.fullName, studentId: request.student.studentId },
    request: { title: `Remove ${request.course.code} · ${hoursLabel(request.course.creditHours)}`, detail: request.reasonLabel },
    advisor: request.requestedBy?.fullName,
    submitted: <time dateTime={request.submittedAt}>{formatCairoDateTime(request.submittedAt)}</time>,
    status: { value: request.status, label: labelFor(REMOVAL_STATUS_LABELS, request.status) },
    openLabel: `open the ${request.course.code} removal request`,
  }));

  return (
    <PageShell
      title="Mandatory-course removal requests"
      description="Advisors ask to take a failed or unattended course off a student's mandatory list."
      backTo={null}
    >
      <FilterBar
        stretch
        status={<StatusFilter label="Request status" options={DECISION_STATUS_OPTIONS} value={status} onChange={(value) => list.update('status', value)} />}
        search={{ value: list.search, onChange: list.setSearch, placeholder: 'Student ID or email, course code, Advisor name or email' }}
        advisor={{
          value: get('advisor'),
          onChange: (value) => list.update('advisor', value),
          options: advisors.options.map((advisor) => ({ value: advisor.id, label: `${advisor.fullName} (${advisor.requestCount})` })),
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
        <ResultLine loading={list.loading} count={list.total} hidden={Boolean(list.error || list.dateError)} />
        {!list.dateError && (
          <RequestTable
            caption="Mandatory-course removal requests, newest first. Open a student's name to review the request."
            rows={rows}
            loading={list.loading}
            error={list.error}
            onRetry={list.refresh}
            widths={['w-[20%]', 'w-[34%]', 'w-[16%]', 'w-[17%]', 'w-[13%]']}
            empty={emptyText(DECISION_STATUS_OPTIONS, status, filtered, 'removal requests')}
          />
        )}
        <Pager page={list.page} totalPages={list.totalPages} disabled={list.loading} onPage={(page) => list.update('page', String(page))} />
      </div>
    </PageShell>
  );
}
