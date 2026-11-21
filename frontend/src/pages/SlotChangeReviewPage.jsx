import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import { Loader2, RotateCcw, Search } from 'lucide-react';
import SlotChangeReviewTable from '../components/student/SlotChangeReviewTable';
import { inputClass, labelClass } from '../components/offerings/fieldStyles';
import useAuth from '../context/useAuth';
import { ROLES, homeFor } from '../constants/roles';
import { optionsFrom } from '../constants/student';
import { SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { getSlotChangeCourseOptions } from '../api/slotChangeApi';
import { userApi } from '../api/userApi';
import useSlotChangeReview from '../hooks/useSlotChangeReview';
import { REVIEW_FILTERS } from '../utils/slotChangeReview';
import errorMessage from '../utils/errorMessage';

export default function SlotChangeReviewPage() {
  const { user } = useAuth();
  const location = useLocation();
  const list = useSlotChangeReview();
  const [options, setOptions] = useState({ courses: [], advisors: [], loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const coordinator = user.role === ROLES.COORDINATOR;
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getSlotChangeCourseOptions({ signal: controller.signal }), coordinator ? userApi.fetchAdvisorFilterOptions({ signal: controller.signal }) : { advisors: [] }])
      .then(([courses, advisors]) => { if (!controller.signal.aborted) setOptions({ courses: courses.courses, advisors: advisors.advisors, loading: false, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setOptions({ courses: [], advisors: [], loading: false, error: errorMessage(error, 'Could not load filter choices.') }); });
    return () => controller.abort();
  }, [coordinator, revision]);
  const filter = (key, label, choices, placeholder) => (
    <div className="min-w-0">
      <label htmlFor={`request-filter-${key}`} className={`${labelClass} mb-1 text-xs`}>{label}</label>
      <select id={`request-filter-${key}`} value={list.params.get(key) || ''} className={inputClass()} onChange={(event) => list.update(key, event.target.value)}>
        <option value="">{placeholder}</option>
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </div>
  );
  const blocked = list.loading || Boolean(list.dateError);
  const filtered = Boolean(list.search.trim() || list.params.get('search') || REVIEW_FILTERS.some((key) => list.params.get(key)));
  return (
    <PageShell title="Slot-change requests" description={coordinator ? 'Search or filter advising-student requests, then select one to view its details.' : 'Search or filter requests from your assigned advising students, then select one to view its details.'} backTo={homeFor(user)} backLabel="Back to home" actions={<Button variant="secondary" onClick={list.refresh} loading={list.loading}>Refresh</Button>}>
      <section aria-label="Slot-change requests" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input type="search" aria-label="Search requests by student ID, name or course code" maxLength={200} value={list.search} onChange={(event) => list.setSearch(event.target.value)} placeholder="Search by student ID (e.g. 64-12345), full name or course code" className={`${inputClass()} pl-9`} />
            </div>
            <div className="flex shrink-0 flex-wrap gap-2"><Button variant="secondary" icon={RotateCcw} onClick={list.reset} disabled={!filtered}>Reset all filters</Button></div>
          </div>
          <div role="group" aria-label="Request filters" className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${coordinator ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
            {filter('status', 'Request status', optionsFrom(SLOT_CHANGE_STATUS_LABELS), 'All statuses')}
            {coordinator && filter('advisor', 'Advisor', [...options.advisors.map((advisor) => ({ value: String(advisor.id), label: advisor.inAdvising ? advisor.fullName : `${advisor.fullName} (removed from advising)` })), { value: 'unassigned', label: 'Unassigned' }], 'All advisors')}
            {filter('course', 'Course', options.courses.map((course) => ({ value: String(course.id), label: `${course.code} - ${course.name}` })), 'All courses')}
            {[['submittedFrom', 'Submitted from (UTC)'], ['submittedTo', 'Submitted to (UTC)']].map(([key, label]) => <div key={key} className="min-w-0"><label htmlFor={`request-filter-${key}`} className={`${labelClass} mb-1 text-xs`}>{label}</label><input id={`request-filter-${key}`} type="date" value={list.params.get(key) || ''} onChange={(event) => list.update(key, event.target.value)} className={inputClass(Boolean(list.dateError))} aria-invalid={Boolean(list.dateError)} aria-describedby={list.dateError ? 'request-date-error' : undefined} /></div>)}
          </div>
          {list.dateError && <p id="request-date-error" role="alert" className="text-sm text-red-700">{list.dateError}</p>}
          {options.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">{options.error}<Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>Retry filter choices</Button></div>}
          <p className="flex min-h-5 items-center text-sm text-gray-500" aria-live="polite">
            {!list.error && !list.dateError && (list.loading ? <><Loader2 aria-hidden="true" className="mr-1 inline h-4 w-4 animate-spin text-indigo-600" />Loading requests...</> : `${list.total} request${list.total === 1 ? '' : 's'}${filtered ? ` match${list.total === 1 ? 'es' : ''} your search` : ''}`)}
          </p>
        </div>
        <div className="p-4 sm:p-5"><SlotChangeReviewTable list={list} listSearch={location.search} hasFilters={filtered} /></div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 p-4 sm:p-5">
          <div className="flex items-center gap-3"><label htmlFor="request-page-size" className="shrink-0 text-sm font-semibold text-gray-700">Rows per page</label><select id="request-page-size" value={list.params.get('pageSize') || '25'} onChange={(event) => list.update('pageSize', event.target.value)} className={inputClass()}>{[25, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}</select></div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600"><Button variant="secondary" disabled={blocked || list.page <= 1} onClick={() => list.update('page', String(list.page - 1))}>Previous</Button><span>Page {list.totalPages ? list.page : 0} of {list.totalPages}</span><Button variant="secondary" disabled={blocked || list.page >= list.totalPages} onClick={() => list.update('page', String(list.page + 1))}>Next</Button></div>
        </div>
      </section>
    </PageShell>
  );
}
