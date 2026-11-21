// One place for every request the Coordinator decides on. Each tab shows the existing list page for that request
// type (with its own search, filters and detail pages); the tab bar shows how many of each are waiting.
import { lazy, Suspense, useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { EmbeddedPageContext } from '../../components/PageShell';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import useCoordinatorRequestCounts from '../../hooks/useCoordinatorRequestCounts';

const LISTS = {
  'slot-changes': lazy(() => import('../SlotChangeReviewPage')),
  'mandatory-removals': lazy(() => import('./MandatoryRemovalRequestsPage')),
  'extra-hours': lazy(() => import('../extra-hours/ExtraHoursListPage')),
  'exit-exams': lazy(() => import('./ExitExamRequestsPage')),
  'graduation-plans': lazy(() => import('./GraduationPlansReviewPage')),
};

export default function CoordinatorRequestsPage() {
  const { type } = useParams();
  const { counts } = useCoordinatorRequestCounts(type); // re-count when switching tabs (after a decision, say)
  const [actionsSlot, setActionsSlot] = useState(null); // where the open tab's buttons (e.g. Refresh) are shown

  if (!LISTS[type]) return <Navigate to={requestsPath(COORDINATOR_REQUEST_TYPES[0].key)} replace />;
  const List = LISTS[type];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Requests</h1>
          <p className="mt-1 text-gray-500">Everything waiting for your decision, by request type. Open a request to approve or reject it.</p>
        </div>
        {/* The open tab's own buttons (e.g. Refresh) appear here, next to the title. */}
        <div ref={setActionsSlot} />
      </div>

      <nav aria-label="Request types" className="-mb-2 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-gray-200">
        {COORDINATOR_REQUEST_TYPES.map(({ key, label, icon: Icon }) => {
          const count = counts[key];
          return (
            <NavLink
              key={key}
              to={requestsPath(key)}
              className={({ isActive }) => `-mb-px flex shrink-0 items-center gap-2 border-b-2 px-1 pb-3 pt-1 text-sm font-semibold transition-colors focus:outline-none focus-visible:text-indigo-700 ${
                isActive ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
              {count > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-5 text-white" aria-label={`${count} waiting`}>{count}</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <EmbeddedPageContext.Provider value={actionsSlot || true}>
        <Suspense fallback={<div role="status" className="flex justify-center py-16 text-indigo-600"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
          <List key={type} />
        </Suspense>
      </EmbeddedPageContext.Provider>
    </div>
  );
}
