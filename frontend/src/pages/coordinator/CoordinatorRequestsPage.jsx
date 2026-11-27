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
  const activeIndex = COORDINATOR_REQUEST_TYPES.findIndex((t) => t.key === type);

  return (
    <div className="space-y-6">
      <PageHeader title="Requests" />

      {/* Like the Academic history tabs (navy, 15px, a sliding underline), but the five types share the full width
          equally. Scrolls sideways on narrow screens instead of squeezing the labels. */}
      <div className="overflow-x-auto">
        <nav aria-label="Request types" className="relative grid min-w-[44rem] auto-cols-fr grid-flow-col border-b border-rule">
          {COORDINATOR_REQUEST_TYPES.map(({ key, label }) => {
            const count = counts[key];
            return (
              <NavLink
                key={key}
                to={requestsPath(key)}
                className={({ isActive }) => `flex items-center justify-center gap-2 px-2 pb-3 pt-2 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
                  isActive ? 'text-indigo-700' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
                {count > 0 && (
                  <span className="rounded-full bg-indigo-600 px-2 text-xs font-bold leading-5 text-white" aria-label={`${count} waiting`}>{count}</span>
                )}
              </NavLink>
            );
          })}
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 h-0.5 bg-indigo-600 motion-safe:transition-transform motion-safe:duration-300"
            style={{ width: `${100 / COORDINATOR_REQUEST_TYPES.length}%`, transform: `translateX(${activeIndex * 100}%)` }}
          />
        </nav>
      </div>

      <EmbeddedPageContext.Provider value>
        <Suspense fallback={<div role="status" className="flex justify-center py-16 text-indigo-600"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
          <List key={type} />
        </Suspense>
      </EmbeddedPageContext.Provider>
    </div>
  );
}
