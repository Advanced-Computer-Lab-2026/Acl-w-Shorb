// One place for every request the Coordinator decides on. Each tab shows the existing list page for that request
// type (with its own search, filters and detail pages); the tab bar shows how many of each are waiting.
// No Refresh button: the counts and the open list update on their own (useAutoRefresh) when a request comes in.
import { lazy, Suspense, useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { EmbeddedPageContext } from '../../components/PageShell';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import useCoordinatorRequestCounts from '../../hooks/useCoordinatorRequestCounts';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import PageHeader from '../../components/ui/PageHeader';

const LISTS = {
  'slot-changes': lazy(() => import('../SlotChangeReviewPage')),
  'mandatory-removals': lazy(() => import('./MandatoryRemovalRequestsPage')),
  'extra-hours': lazy(() => import('../extra-hours/ExtraHoursListPage')),
  'exit-exams': lazy(() => import('./ExitExamRequestsPage')),
  'graduation-plans': lazy(() => import('./GraduationPlansReviewPage')),
};

export default function CoordinatorRequestsPage() {
  const { type } = useParams();
  const [ticks, setTicks] = useState(0);
  useAutoRefresh(() => setTicks((n) => n + 1));
  const { counts } = useCoordinatorRequestCounts(`${type}-${ticks}`); // also re-counts when switching tabs

  if (!LISTS[type]) return <Navigate to={requestsPath(COORDINATOR_REQUEST_TYPES[0].key)} replace />;
  const List = LISTS[type];

  return (
    <div className="space-y-6">
      <PageHeader title="Requests" />

      <nav aria-label="Request types" className="-mb-2 flex gap-8 overflow-x-auto overflow-y-hidden border-b border-rule">
        {COORDINATOR_REQUEST_TYPES.map(({ key, label }) => {
          const count = counts[key];
          return (
            <NavLink
              key={key}
              to={requestsPath(key)}
              className={({ isActive }) => `-mb-px flex shrink-0 items-center gap-2 border-b-2 px-1 pb-4 pt-2 text-base font-semibold transition-colors focus:outline-none focus-visible:text-indigo-700 ${
                isActive ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-muted hover:border-muted hover:text-ink'
              }`}
            >
              {label}
              {count > 0 && (
                <span className="rounded-full bg-indigo-600 px-2 text-xs font-bold leading-5 text-white" aria-label={`${count} waiting`}>{count}</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <EmbeddedPageContext.Provider value>
        <Suspense fallback={<div role="status" className="flex justify-center py-16 text-indigo-600"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
          <List key={type} />
        </Suspense>
      </EmbeddedPageContext.Provider>
    </div>
  );
}
