// Req 8 (Coordinator / Administrator) and Req 51-52 (Advisor): search and filters for the student directory.
// Same layout as the request lists (components/requests/RequestList.jsx): the filter box, then student type as a segmented row under it;
// search, Advisor, major and semester always visible, every other filter behind "More filters" and shown as a removable chip
// while that panel is closed. Filters combine, live in the URL, and "Clear filters" clears them and the search.
// Advisors only see advising students, so they get no type row and only the advising filters (Req 52).
import { useEffect, useState } from 'react';
import { userApi } from '../../api/userApi';
import { FilterBar, FilterSelect, StatusFilter } from '../requests/RequestList';
import {
  ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, NORMAL_WORKFLOW_STATUSES, PENDING_REQUEST_LABELS,
  WORKFLOW_STATUS_LABELS, optionsFrom,
} from '../../constants/student';

const MAJORS = [{ value: 'CS', label: 'CS' }, { value: 'DMET', label: 'DMET' }, { value: 'UNDECLARED', label: 'Undeclared' }];
const SEMESTERS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));
const STANDINGS = [{ value: 'good', label: 'Good standing' }, { value: 'probation', label: 'Probation' }];
const ACCOUNT_STATUSES = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }];
const TYPES = [{ value: 'all', label: 'All students' }, { value: 'advising', label: 'Advising' }, { value: 'normal', label: 'Normal' }];

/**
 * Advisor dropdown: "My assigned students" (an advisor's own id, Req 52), the advisors in the advising system
 * (plus removed ones who still have students, labelled), and Unassigned. The server picks who qualifies.
 */
function useAdvisorOptions(currentUserId) {
  const [advisors, setAdvisors] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    userApi.fetchAdvisorFilterOptions({ signal: controller.signal })
      .then((data) => setAdvisors(data.advisors || []))
      .catch(() => { if (!controller.signal.aborted) setAdvisors([]); }); // the other filters still work
    return () => controller.abort();
  }, []);
  const others = advisors.filter((a) => String(a.id) !== String(currentUserId));
  return [
    ...(currentUserId && advisors.some((a) => String(a.id) === String(currentUserId)) ? [{ value: String(currentUserId), label: 'My assigned students' }] : []),
    ...others.map((a) => ({ value: String(a.id), label: a.inAdvising ? a.fullName : `${a.fullName} (removed from advising)` })),
    { value: 'unassigned', label: 'Unassigned' },
  ];
}

export default function StudentFilterBar({
  filters, updateFilter, advisingOnly = false, currentUserId, search, onSearch, canClear, onClear,
}) {
  const advisorOptions = useAdvisorOptions(currentUserId);
  const statusKeys = Object.keys(WORKFLOW_STATUS_LABELS).filter((k) => !advisingOnly || !NORMAL_WORKFLOW_STATUSES.includes(k));

  // The filters behind "More filters", in the order they appear (Req 8 and 52 name all of them).
  // Always visible next to the search and Advisor (the filters used most).
  // Advisors get Schedule status in the first row (it fills the row beside Major); the Coordinator keeps it under More.
  const statusFilter = { id: 'status', label: 'Schedule status', options: optionsFrom(WORKFLOW_STATUS_LABELS, statusKeys) };
  const visible = [
    { id: 'major', label: 'Major', options: MAJORS },
    ...(!advisingOnly ? [{ id: 'semester', label: 'Semester', options: SEMESTERS }] : [statusFilter]),
  ];
  const more = [
    ...(!advisingOnly ? [statusFilter] : []),
    { id: 'blockingStep', label: 'Blocking step', options: optionsFrom(BLOCKING_STEP_LABELS) },
    { id: 'pendingRequestType', label: 'Pending request', options: optionsFrom(PENDING_REQUEST_LABELS) },
    { id: 'advisingReason', label: 'Advising reason', options: optionsFrom(ADVISING_REASON_LABELS) },
    ...(!advisingOnly ? [
      { id: 'standing', label: 'Academic standing', options: STANDINGS },
      { id: 'accountStatus', label: 'Account status', options: ACCOUNT_STATUSES },
    ] : []),
  ];
  const chips = more.filter((filter) => filters[filter.id]).map((filter) => ({
    key: filter.id,
    label: `${filter.label}: ${filter.options.find((option) => option.value === filters[filter.id])?.label || filters[filter.id]}`,
    onRemove: () => updateFilter(filter.id, ''),
  }));

  return (
    <FilterBar
      statusBelow
      status={!advisingOnly && (
        <StatusFilter label="Student type" options={TYPES} value={filters.studentType || 'all'} onChange={(value) => updateFilter('studentType', value === 'all' ? '' : value)} />
      )}
      search={{ label: 'Search students', value: search, onChange: onSearch, maxLength: 200, placeholder: 'Student ID (e.g. 64-12345), full name or GUC email' }}
      advisor={{ value: filters.advisor, onChange: (value) => updateFilter('advisor', value), options: advisorOptions }}
      fields={visible.map((filter) => (
        <FilterSelect
          key={filter.id}
          label={filter.label}
          placeholder={{ major: 'All majors', semester: 'All semesters' }[filter.id] || 'All'}
          value={filters[filter.id]}
          options={filter.options}
          onChange={(value) => updateFilter(filter.id, value)}
        />
      ))}
      more={more.map((filter) => (
        <FilterSelect
          key={filter.id}
          id={`student-filter-${filter.id}`}
          label={filter.label}
          value={filters[filter.id]}
          options={filter.options}
          onChange={(value) => updateFilter(filter.id, value)}
        />
      ))}
      moreCount={chips.length}
      chips={chips}
      canClear={canClear}
      onClear={onClear}
    />
  );
}
