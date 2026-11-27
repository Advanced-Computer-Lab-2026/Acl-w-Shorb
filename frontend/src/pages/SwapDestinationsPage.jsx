import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { swapApi } from '../api/swapApi';
import ScheduleComparisonModal from '../components/ScheduleComparisonModal';
import ScheduleGrid from '../components/ScheduleGrid';
import { Calendar, Loader2, AlertCircle , ArrowLeft, ArrowLeftRight} from 'lucide-react';
import errorMessage from '../utils/errorMessage';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import ConfirmDialog from '../components/ui/ConfirmDialog';

const placeKey = (group) => `${group._id}:${group.tutorialNumber ?? ''}`;
const placeName = (group) => (group.tutorialNumber != null ? `Group ${group.groupNumber} · Tutorial ${group.tutorialNumber}` : `Group ${group.groupNumber}`);
const formatDeadline = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function SwapDestinationsPage() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const setGroupChosen = (group, checked) => {
    setChosen((prev) => {
      const next = new Set(prev);
      const key = placeKey(group);
      if (checked) next.add(key); else next.delete(key);
      return next;
    });
  };

  const submitRequest = async () => {
    const closesAt = data?.swapClosesAt ?? data?.swapDeadline;
    if (!closesAt || new Date(closesAt).getTime() <= Date.now()) {
      setNow(Date.now());
      setSubmitError('The swap deadline has passed. You can no longer submit a request.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const desired = data.destinations
        .filter((g) => chosen.has(placeKey(g)))
        .map((g) => ({ groupId: g._id, tutorialNumber: g.tutorialNumber ?? null }));
      await swapApi.submitRequest(desired);
      setSubmitted(true);
      setConfirmOpen(false);
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        setIsLoading(true);
        const response = await swapApi.getScheduleData();
        // Adjust .data based on your axios interceptor
        setData(response.data || response); 
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };
    fetchDashboard();
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-indigo-600 animate-pulse gap-3">
        <Loader2 className="animate-spin w-8 h-8" />
        <p className="font-medium">Finding eligible swap destinations...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto p-6">
        <Link
        to="/student/schedule"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back to My Schedule
      </Link>
        <div className="p-4 bg-red-50 text-red-700 rounded-lg flex items-center gap-3">
          <AlertCircle size={20} />
          <p>{error}</p>
        </div>
      </div>
    );
  }

  // Req 35: no submitting after the deadline (the server rejects it too). swapClosesAt = when submitting
  // really closes: the deadline, unless the backend's dev override keeps swaps open.
  const swapClosesAt = data.swapClosesAt ?? data.swapDeadline;
  const deadlinePassed = !swapClosesAt || !(new Date(swapClosesAt).getTime() > now);

  return (
    <div className="max-w-7xl mx-auto p-6 animate-fade-in">
      <Link
        to="/student/schedule"
        className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4">
        <ArrowLeft className="w-4 h-4" />
          Back to My Schedule
      </Link>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Available Swap Destinations</h1>
        <p className="text-gray-500 mt-1">
          These tutorials (in any study group of your major and semester) have exactly your courses. Click one to compare schedules.
        </p>
        <p className="mt-2 text-sm font-medium text-gray-700">
          You are in Group {data.currentGroupNumber}
          {data.currentTutorialNumber != null ? ` · Tutorial ${data.currentTutorialNumber}` : ''}.
        </p>
        {data.swapDeadline && (
          <p className="mt-1 text-sm text-gray-500">
            {!deadlinePassed
              ? `Swap requests close on ${formatDeadline(swapClosesAt)}.`
              : `The swap deadline passed on ${formatDeadline(data.swapDeadline)}. You can no longer submit a request.`}
          </p>
        )}
      </div>

      <section className="mb-8" aria-labelledby="current-schedule-heading">
        <h2 id="current-schedule-heading" className="text-base font-semibold text-gray-900">Your current schedule</h2>
        <p className="mb-3 text-sm text-gray-500">This is the schedule you will give up. It comes from your processed record and cannot be edited.</p>
        {data.currentScheduleEvents?.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <ScheduleGrid events={data.currentScheduleEvents} />
          </div>
        ) : (
          <p className="text-sm text-gray-500">Your schedule has no sessions to show.</p>
        )}
      </section>

      {submitted && (
        <div className="mb-6">
          <Alert variant="success">
            Your swap request is open. <Link to="/student/swaps" className="font-medium underline">View my requests</Link>
          </Alert>
        </div>
      )}

      {data.destinations.length === 0 ? (
        <div className="text-center py-16 bg-gray-50 rounded-xl border border-gray-200 flex flex-col items-center">
          <Calendar size={48} className="text-gray-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-900">No matches found</h3>
          <p className="text-gray-500">There are currently no other published tutorials that exactly match your enrolled courses.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {data.destinations.map(group => (
            <div key={placeKey(group)} className="flex flex-col gap-2">
            <button
              onClick={() => setSelectedGroup(group)}
              className="flex flex-col text-left bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-indigo-300 hover:ring-1 hover:ring-indigo-300 transition-all group focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <div className="flex justify-between items-start mb-4 w-full">
                <div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 mb-2">
                    Exact Match
                  </span>
                  <h3 className="text-lg font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">
                    {group.tutorialNumber != null ? `Group ${group.groupNumber} · Tutorial ${group.tutorialNumber}` : `Group ${group.groupNumber}`}
                  </h3>
                  {group.tutorialNumber == null && group.label && <p className="text-xs text-gray-500">{group.label}</p>}
                </div>
              </div>
              
              <div className="w-full relative aspect-[4/3] bg-gray-50 rounded-lg overflow-hidden border border-gray-100 pointer-events-none">
                <div className="absolute top-0 left-0 origin-top-left scale-[0.35] w-[285%] h-[285%]">
                  <ScheduleGrid events={group.events} />
                </div>
              </div>

              <p className="text-[10px] text-gray-400 text-center mt-3 uppercase tracking-wider w-full">
                Click to Compare
              </p>
            </button>
            <label className={`flex items-center gap-2 px-1 text-sm ${submitted || deadlinePassed ? 'cursor-not-allowed text-gray-400' : 'cursor-pointer text-gray-700'}`}>
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-600"
                checked={chosen.has(placeKey(group))}
                onChange={(event) => setGroupChosen(group, event.target.checked)}
                disabled={submitted || deadlinePassed}
              />
              Request {placeName(group)}
            </label>
            </div>
          ))}
        </div>
      )}

      {data.destinations.length > 0 && !submitted && (
        <div className="sticky bottom-0 -mx-6 mt-8 flex flex-col gap-3 border-t border-gray-200 bg-white px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600" aria-live="polite">
            {deadlinePassed
              ? 'The swap deadline has passed. You can no longer submit a request.'
              : chosen.size === 0 ? 'Tick one or more tutorials you would accept.' : `${chosen.size} selected`}
          </p>
          <Button icon={ArrowLeftRight} disabled={chosen.size === 0 || deadlinePassed} onClick={() => { setSubmitError(null); setConfirmOpen(true); }}>
            Submit swap request
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Submit swap request?"
        confirmLabel="Submit request"
        confirmVariant="primary"
        icon={ArrowLeftRight}
        loading={submitting}
        confirmDisabled={deadlinePassed}
        error={submitError || (deadlinePassed ? 'The swap deadline has passed. You can no longer submit a request.' : null)}
        onConfirm={submitRequest}
        onCancel={() => setConfirmOpen(false)}
      >
        You will swap your whole schedule from Group {data.currentGroupNumber}
        {data.currentTutorialNumber != null ? ` · Tutorial ${data.currentTutorialNumber}` : ''} into one of the {chosen.size} tutorial{chosen.size === 1 ? '' : 's'} you selected.
        You can have only one open request at a time.
      </ConfirmDialog>

      {/* Comparison Modal */}
      <ScheduleComparisonModal 
        isOpen={!!selectedGroup}
        onClose={() => setSelectedGroup(null)}
        currentEvents={data.currentScheduleEvents} // Formatted in backend
        targetGroup={selectedGroup}
        onCancel={(group) => {
          setGroupChosen(group, false);
          setSelectedGroup(null);
        }}
        onRequestSwap={(group) => {
          setGroupChosen(group, true);
          setSelectedGroup(null);
        }}
        requestDisabled={submitted || deadlinePassed}
      />
    </div>
  );
}
