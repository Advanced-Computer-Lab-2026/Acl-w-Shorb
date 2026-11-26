// Reqs 43-46: slot-change requests for Advisors (their own students) and the Coordinator (all students).
// Same list layout as the other request types (components/requests/RequestList.jsx). The Coordinator's list opens on Pending.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageShell from '../components/PageShell';
import DateField from '../components/ui/DateField';
import { textLinkClass } from '../components/ui/oxford';
import { FilterBar, FilterSelect, Pager, RequestTable, ResultLine, StatusFilter } from '../components/requests/RequestList';
import useAuth from '../context/useAuth';
import { ROLES, homeFor } from '../constants/roles';
import { COMPONENT_LABELS, labelFor } from '../constants/student';
import { SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { DECISION_STATUS_OPTIONS } from '../constants/requestLists';
import { getSlotChangeCourseOptions } from '../api/slotChangeApi';
import { userApi } from '../api/userApi';
import useSlotChangeReview from '../hooks/useSlotChangeReview';
import { formatReviewDate } from '../utils/slotChangeReview';
import { ALL_STATUSES, statusFromParams, chipDate, emptyText } from '../utils/requestStatus';
import errorMessage from '../utils/errorMessage';

export default function SlotChangeReviewPage() {
  const { user } = useAuth();
  const location = useLocation();
  const coordinator = user.role === ROLES.COORDINATOR;
  const defaultStatus = coordinator ? 'pending' : ALL_STATUSES;
  const list = useSlotChangeReview({ defaultStatus });
  const [options, setOptions] = useState({ courses: [], advisors: [], error: '' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getSlotChangeCourseOptions({ signal: controller.signal }), coordinator ? userApi.fetchAdvisorFilterOptions({ signal: controller.signal }) : { advisors: [] }])
      .then(([courses, advisors]) => { if (!controller.signal.aborted) setOptions({ courses: courses.courses, advisors: advisors.advisors, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setOptions({ courses: [], advisors: [], error: errorMessage(error, 'Could not load the filter choices.') }); });
    return () => controller.abort();
  }, [coordinator, revision]);

  const get = (key) => list.params.get(key) || '';
  const course = get('course');
  const from = get('submittedFrom');
  const to = get('submittedTo');
  const courseLabel = options.courses.find((option) => String(option.id) === course);
  const chips = [
    coordinator && course && { key: 'course', label: `Course: ${courseLabel ? courseLabel.code : 'selected'}`, onRemove: () => list.update('course', '') },
    from && { key: 'from', label: `From ${chipDate(from)}`, onRemove: () => list.update('submittedFrom', '') },
    to && { key: 'to', label: `To ${chipDate(to)}`, onRemove: () => list.update('submittedTo', '') },
  ].filter(Boolean);
  const filtered = Boolean(list.search.trim() || get('search') || get('advisor') || get('student') || course || chips.length);

  const rows = list.requests.map((request) => ({
    id: request.id,
    to: `/slot-change-requests/${request.id}`,
    state: { listSearch: location.search },
    student: { name: request.student.fullName, studentId: request.student.studentId },
    request: { title: `${request.course.code} ${labelFor(COMPONENT_LABELS, request.componentType).toLowerCase()} change`, detail: request.course.name },
    advisor: request.advisor?.fullName,
    submitted: request.createdAt ? <time dateTime={request.createdAt}>{formatReviewDate(request.createdAt)}</time> : 'Not recorded',
    status: { value: request.status, label: labelFor(SLOT_CHANGE_STATUS_LABELS, request.status) },
    openLabel: `open the ${request.course.code} request`,
  }));

  return (
    <PageShell
      title="Slot-change requests"
      description={coordinator ? 'Advising students asking to move to another tutorial or lab.' : 'Requests from your advising students to move to another tutorial or lab.'}
      backTo={homeFor(user)}
      backLabel="Back to home"
      actions={<button type="button" onClick={list.refresh} disabled={list.loading} className={textLinkClass}>Refresh</button>}
    >
      <FilterBar
        status={<StatusFilter label="Request status" options={DECISION_STATUS_OPTIONS} value={statusFromParams(list.params, 'status', defaultStatus)} onChange={(value) => list.update('status', value)} />}
        search={{ label: 'Search', value: list.search, onChange: list.setSearch, maxLength: 200, placeholder: 'Student ID, name or course code' }}
        advisor={coordinator ? {
          value: get('advisor'),
          onChange: (value) => list.update('advisor', value),
          options: [...options.advisors.map((advisor) => ({ value: String(advisor.id), label: advisor.inAdvising ? advisor.fullName : `${advisor.fullName} (removed from advising)` })), { value: 'unassigned', label: 'No advisor' }],
          error: options.error,
          onRetry: () => setRevision((value) => value + 1),
        } : null}
        // Advisors have no Advisor filter (they only see their own students), so Course is shown beside the search.
        fields={!coordinator && <FilterSelect label="Course" placeholder="All courses" value={course} onChange={(value) => list.update('course', value)} options={options.courses.map((option) => ({ value: String(option.id), label: `${option.code} · ${option.name}` }))} />}
        more={<>
          {coordinator && <FilterSelect label="Course" placeholder="All courses" value={course} onChange={(value) => list.update('course', value)} options={options.courses.map((option) => ({ value: String(option.id), label: `${option.code} · ${option.name}` }))} />}
          <DateField label="Submitted from (UTC)" value={from} onChange={(value) => list.update('submittedFrom', value)} invalid={Boolean(list.dateError)} />
          <DateField label="Submitted to (UTC)" value={to} onChange={(value) => list.update('submittedTo', value)} invalid={Boolean(list.dateError)} />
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
            caption="Slot-change requests, newest first. Open a student's name to review the request."
            rows={rows}
            loading={list.loading}
            error={list.error}
            onRetry={list.refresh}
            showAdvisor={coordinator}
            empty={emptyText(DECISION_STATUS_OPTIONS, statusFromParams(list.params, 'status', defaultStatus), filtered, 'slot-change requests')}
          />
        )}
        <Pager page={list.page} totalPages={list.totalPages} disabled={list.loading} onPage={(page) => list.update('page', String(page))} pageSize={get('pageSize') || '25'} onPageSize={(value) => list.update('pageSize', value)} />
      </div>
    </PageShell>
  );
}
