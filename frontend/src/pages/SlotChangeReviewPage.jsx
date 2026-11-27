// Reqs 43-46: slot-change requests for Advisors (their own students) and the Coordinator (all students).
// Same list layout as the other request types (components/requests/RequestList.jsx): the submission dates under
// "More filters" like the mandatory-removal list, the table in a white card with its count line, Previous/Next only when there is more than one page.
// The Coordinator's list opens on Pending.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageShell from '../components/PageShell';
import DateField from '../components/ui/DateField';
import { FilterBar, FilterSelect, Pager, RequestTable, StatusFilter } from '../components/requests/RequestList';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { COMPONENT_LABELS, labelFor } from '../constants/student';
import { SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { DECISION_STATUS_OPTIONS } from '../constants/requestLists';
import { getSlotChangeCourseOptions } from '../api/slotChangeApi';
import { userApi } from '../api/userApi';
import useSlotChangeReview from '../hooks/useSlotChangeReview';
import useAutoRefresh from '../hooks/useAutoRefresh';
import { formatReviewDate } from '../utils/slotChangeReview';
import { ALL_STATUSES, statusFromParams, chipDate, emptyText } from '../utils/requestStatus';
import errorMessage from '../utils/errorMessage';

export default function SlotChangeReviewPage() {
  const { user } = useAuth();
  const location = useLocation();
  const coordinator = user.role === ROLES.COORDINATOR;
  const defaultStatus = ALL_STATUSES; // every list opens on All: a decided request stays in view with its new status
  const list = useSlotChangeReview({ defaultStatus });
  useAutoRefresh(list.refresh); // no Refresh button: new and withdrawn requests show up on their own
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
  const chips = [
    from && { key: 'from', label: `From ${chipDate(from)}`, onRemove: () => list.update('submittedFrom', '') },
    to && { key: 'to', label: `To ${chipDate(to)}`, onRemove: () => list.update('submittedTo', '') },
  ].filter(Boolean);
  const filtered = Boolean(list.search.trim() || get('search') || get('advisor') || get('student') || course || from || to);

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
      description={coordinator ? 'Advising students asking to move to another tutorial or lab.' : undefined}
      backTo={null}
    >
      <FilterBar
        stretch
        status={<StatusFilter label="Request status" options={DECISION_STATUS_OPTIONS} value={statusFromParams(list.params, 'status', defaultStatus)} onChange={(value) => list.update('status', value)} />}
        search={{ label: 'Search', value: list.search, onChange: list.setSearch, maxLength: 200, placeholder: 'ID, name or course' }}
        advisor={coordinator ? {
          value: get('advisor'),
          onChange: (value) => list.update('advisor', value),
          options: [...options.advisors.map((advisor) => ({ value: String(advisor.id), label: advisor.inAdvising ? advisor.fullName : `${advisor.fullName} (removed from advising)` })), { value: 'unassigned', label: 'No advisor' }],
          error: options.error,
          onRetry: () => setRevision((value) => value + 1),
        } : null}
        // Course sits beside the search (and the Coordinator's Advisor); the submission dates are under "More filters",
        // as on the mandatory-removal list, with a chip for each date while they are hidden.
        fields={<FilterSelect label="Course" placeholder="All courses" value={course} onChange={(value) => list.update('course', value)} options={options.courses.map((option) => ({ value: String(option.id), label: `${option.code} · ${option.name}` }))} />}
        more={<>
          <DateField label="Submitted from" value={from} onChange={(value) => list.update('submittedFrom', value)} invalid={Boolean(list.dateError)} />
          <DateField label="Submitted to" value={to} onChange={(value) => list.update('submittedTo', value)} invalid={Boolean(list.dateError)} />
        </>}
        moreCount={chips.length}
        chips={chips}
        canClear={filtered}
        onClear={list.reset}
        dateError={list.dateError}
      />
      <div className="space-y-3">
        {!list.dateError && (
          <RequestTable
            caption="Slot-change requests, newest first. Open a student's name to review the request."
            rows={rows}
            loading={list.loading}
            error={list.error}
            onRetry={list.refresh}
            showAdvisor={coordinator}
            count={list.total}
            empty={emptyText(DECISION_STATUS_OPTIONS, statusFromParams(list.params, 'status', defaultStatus), filtered, 'slot-change requests')}
          />
        )}
        <Pager page={list.page} totalPages={list.totalPages} disabled={list.loading} onPage={(page) => list.update('page', String(page))} />
      </div>
    </PageShell>
  );
}
