// Req 8 / Req 52: student directory filters. They combine, live in the URL, and "Reset all filters" (on the
// page) clears them. Advisors only see advising students, so they get the advising filters only.
import { useEffect, useState } from 'react';
import { userApi } from '../../api/userApi';
import { inputClass, labelClass } from '../offerings/fieldStyles';
import {
  ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, NORMAL_WORKFLOW_STATUSES, PENDING_REQUEST_LABELS,
  WORKFLOW_STATUS_LABELS, optionsFrom,
} from '../../constants/student';

const MAJORS = [{ value: 'CS', label: 'CS' }, { value: 'DMET', label: 'DMET' }, { value: 'UNDECLARED', label: 'Undeclared' }];
const SEMESTERS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));

function Filter({ id, label, value, options, onChange, allLabel = 'All' }) {
  return (
    <div className="min-w-0">
      <label htmlFor={`student-filter-${id}`} className={`${labelClass} mb-1 text-xs`}>{label}</label>
      <select id={`student-filter-${id}`} value={value || ''} onChange={(e) => onChange(id, e.target.value)} className={inputClass()}>
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/**
 * Advisor dropdown: "My assigned students" (an advisor's own id), the advisors in the advising system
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
  filters, updateFilter, advisingOnly = false, currentUserId,
}) {
  const advisorOptions = useAdvisorOptions(currentUserId);
  const statusKeys = Object.keys(WORKFLOW_STATUS_LABELS).filter((k) => !advisingOnly || !NORMAL_WORKFLOW_STATUSES.includes(k));

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="group" aria-label="Student filters">
      {!advisingOnly && (
        <Filter id="studentType" label="Student type" value={filters.studentType} onChange={updateFilter} options={[{ value: 'normal', label: 'Normal' }, { value: 'advising', label: 'Advising' }]} />
      )}
      <Filter id="advisor" label="Advisor" value={filters.advisor} onChange={updateFilter} options={advisorOptions} allLabel="All advisors" />
      <Filter id="major" label="Major" value={filters.major} onChange={updateFilter} options={MAJORS} allLabel="All majors" />
      <Filter id="advisingReason" label="Advising reason" value={filters.advisingReason} onChange={updateFilter} options={optionsFrom(ADVISING_REASON_LABELS)} />
      <Filter id="status" label="Schedule status" value={filters.status} onChange={updateFilter} options={optionsFrom(WORKFLOW_STATUS_LABELS, statusKeys)} />
      <Filter id="pendingRequestType" label="Pending request" value={filters.pendingRequestType} onChange={updateFilter} options={optionsFrom(PENDING_REQUEST_LABELS)} />
      <Filter id="blockingStep" label="Blocking step" value={filters.blockingStep} onChange={updateFilter} options={optionsFrom(BLOCKING_STEP_LABELS)} />
      {!advisingOnly && (
        <>
          <Filter id="semester" label="Semester" value={filters.semester} onChange={updateFilter} options={SEMESTERS} />
          <Filter id="standing" label="Academic standing" value={filters.standing} onChange={updateFilter} options={[{ value: 'good', label: 'Good' }, { value: 'probation', label: 'Probation' }]} />
          <Filter id="accountStatus" label="Account status" value={filters.accountStatus} onChange={updateFilter} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </>
      )}
    </div>
  );
}
