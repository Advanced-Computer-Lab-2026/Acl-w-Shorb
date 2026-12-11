import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import ScheduleGrid from '../components/ScheduleGrid';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { swapApi } from '../api/swapApi';
import errorMessage from '../utils/errorMessage';
import { entityId, groupLabel, itemSections, scheduleItems } from '../utils/schedule';
import { minuteToTime } from '../utils/schedulingPreferences';
import './StudentSwapsPage.css';

const asRequests = (data) => Array.isArray(data) ? data : (Array.isArray(data?.requests) ? data.requests : []);
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function formatDate(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? dateFormat.format(date) : 'Not available';
}

function GroupChips({ groups }) {
  if (!groups?.length) return <p className="text-sm text-muted">None listed</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {groups.map((group) => (
        <li key={`${entityId(group)}:${group.tutorialNumber ?? ''}`} className="rounded-sm bg-indigo-50 px-2.5 py-1 text-sm font-medium text-indigo-700">
          {groupLabel(group)}
        </li>
      ))}
    </ul>
  );
}

function RequestTimetable({ schedule }) {
  const events = scheduleItems(schedule).flatMap((item) => itemSections(item).flatMap((section) => (
    (section.meetings ?? []).map((meeting) => ({
      courseCode: item.courseCode || item.code || item.course?.code,
      courseName: item.courseName || item.name || item.course?.name,
      creditHours: item.creditHours,
      type: section.type,
      slotLabel: section.label,
      day: meeting.day,
      startTime: meeting.startTime || minuteToTime(meeting.startMinute),
      endTime: meeting.endTime || minuteToTime(meeting.endMinute),
      room: meeting.room,
    }))
  ))).filter((event) => event.day && event.startTime);
  return events.length > 0 ? <ScheduleGrid events={events} fitToWidth compact />
    : <p className="text-sm text-muted">No schedule details are available.</p>;
}

function RequestRow({ request, own, onAction, busy }) {
  const completing = !own;
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  return (
    <div className="min-w-0 border-b border-rule last:border-b-0">
      <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded((value) => !value)} className={`flex w-full cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4 text-left text-ink hover:bg-indigo-50/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 sm:px-6 ${expanded ? 'bg-indigo-50/60' : ''}`}>
        <span className="min-w-0 flex-1">
          <strong className="block font-serif text-xl font-semibold leading-tight text-indigo-600">
            {groupLabel(own ? request.desiredGroups?.[0] ?? request.currentGroup : request.currentGroup)}
          </strong>
          <span className="mt-1 block text-xs text-muted">
            {own ? `Submitted ${formatDate(request.createdAt)}` : `Available until ${formatDate(request.expiresAt)}`}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={`size-5 shrink-0 text-indigo-600 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      <div id={panelId} className="swap-request-expansion" data-expanded={expanded} inert={!expanded}>
      <div className="swap-request-expansion-inner">
      <div className="min-w-0 space-y-5 border-t border-rule px-4 py-5 sm:px-6">
        {own ? (
          request.desiredGroups?.length ? request.desiredGroups.map((group) => (
            <section key={`${entityId(group)}:${group.tutorialNumber ?? ''}`}>
              <h2 className="mb-3 text-sm font-semibold text-ink">{groupLabel(group)} timetable</h2>
              <RequestTimetable schedule={group.schedule} />
            </section>
          )) : <RequestTimetable />
        ) : (
          <>
            <div>
              <h2 className="mb-2 text-sm font-semibold text-ink">Requested destinations</h2>
              <GroupChips groups={request.desiredGroups} />
            </div>
            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink">Schedule you would receive</h2>
              <RequestTimetable schedule={request.requesterSchedule || request.schedule} />
            </section>
          </>
        )}
        <div className="flex justify-end border-t border-rule pt-4">
          <Button variant={completing ? 'primary' : 'secondary'} disabled={busy} onClick={() => onAction({ kind: completing ? 'complete' : 'withdraw', request })}>
            {completing ? 'Review swap' : 'Withdraw request'}
          </Button>
        </div>
      </div>
      </div>
      </div>
    </div>
  );
}

async function loadRequests() {
  const [eligible, mine, { blockedReason }] = await Promise.all([
    swapApi.listEligibleRequests(), swapApi.listMyRequests('open'), swapApi.getAvailability(),
  ]);
  return { blockedReason, eligible: asRequests(eligible), mine: asRequests(mine).filter((request) => request.status === 'open') };
}

export default function StudentSwapsPage() {
  const [params, setParams] = useSearchParams();
  const own = params.get('tab') === 'mine';
  const [{ eligible, mine, blockedReason }, setRequests] = useState({ eligible: [], mine: [], blockedReason: null });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [withdrawalNotice, setWithdrawalNotice] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const tabRefs = useRef([]);
  const indicatorRef = useRef(null);

  useLayoutEffect(() => {
    const indicator = indicatorRef.current;
    const activeButton = tabRefs.current[own ? 1 : 0];
    if (!indicator || !activeButton) return undefined;

    const positionIndicator = () => {
      const x = activeButton.offsetLeft;
      const y = activeButton.offsetTop + activeButton.offsetHeight - indicator.offsetHeight;
      indicator.style.transform = `translate(${x}px, ${y}px) scaleX(${activeButton.offsetWidth})`;
    };
    positionIndicator();
    const observer = new ResizeObserver(positionIndicator);
    observer.observe(indicator.parentElement);
    tabRefs.current.forEach((button) => { if (button) observer.observe(button); });
    return () => observer.disconnect();
  }, [own]);

  useEffect(() => {
    let ignore = false;
    loadRequests().then((requests) => {
      if (!ignore) setRequests(requests);
    }).catch((error) => {
      if (!ignore) setError(errorMessage(error, 'Could not load swap requests.'));
    }).finally(() => {
      if (!ignore) setLoading(false);
    });
    return () => { ignore = true; };
  }, []);

  useEffect(() => {
    if (!withdrawalNotice) return undefined;
    const timer = window.setTimeout(() => setWithdrawalNotice(0), 4000);
    return () => window.clearTimeout(timer);
  }, [withdrawalNotice]);

  async function reload() {
    setRefreshing(true);
    setError('');
    try {
      setRequests(await loadRequests());
    } catch (error) {
      setError(errorMessage(error, 'Could not refresh swap requests.'));
    } finally {
      setRefreshing(false);
    }
  }

  async function confirmAction() {
    if (!dialog) return;
    const id = entityId(dialog.request);
    setBusy(true);
    setActionError('');
    setSuccess('');
    try {
      if (dialog.kind === 'complete') {
        await swapApi.completeRequest(id);
        setRequests((previous) => ({ ...previous, eligible: previous.eligible.filter((request) => entityId(request) !== id) }));
        setSuccess('Swap completed. Your updated schedule is available in My Schedule.');
      } else {
        await swapApi.withdrawRequest(id);
        setRequests((previous) => ({ ...previous, mine: previous.mine.filter((request) => entityId(request) !== id) }));
        setWithdrawalNotice((previous) => previous + 1);
      }
      setDialog(null);
      await reload();
    } catch (error) {
      setActionError(errorMessage(error, 'Could not update the swap request.'));
    } finally {
      setBusy(false);
    }
  }

  const requests = own ? mine : eligible;
  const completing = dialog?.kind === 'complete';

  return (
    <div className="space-y-4">
      <header className="rounded-sm border border-rule bg-white px-4 pt-5 sm:px-6">
      <h1 className="font-serif text-4xl font-semibold text-ink">Swap requests</h1>
      <div className="relative mt-4 flex flex-wrap items-center gap-x-5 border-b border-rule" role="group" aria-label="Request views">
        {[['Eligible requests', eligible.length, false], ['My requests', mine.length, true]].map(([label, count, myRequests], index) => (
          <button
            key={label}
            ref={(element) => { tabRefs.current[index] = element; }}
            type="button"
            aria-pressed={own === myRequests}
            className="min-h-11 px-3 text-sm font-semibold text-muted hover:text-indigo-600 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 aria-pressed:bg-white aria-pressed:text-indigo-600"
            onClick={() => setParams((previous) => {
              const next = new URLSearchParams(previous);
              if (myRequests) next.set('tab', 'mine');
              else next.delete('tab');
              return next;
            })}
          >
            {label}{!loading && ` (${count})`}
          </button>
        ))}
        <span className="swap-tab-indicator" ref={indicatorRef} aria-hidden="true" />
      </div>
      </header>

      <Alert>{error}</Alert>
      <Alert variant="success">{success}</Alert>
      {withdrawalNotice > 0 && (
        <div key={withdrawalNotice} role="status" className="swap-withdrawal-notice">Swap request withdrawn.</div>
      )}

      <section key={own ? 'mine' : 'eligible'} aria-label={own ? 'My requests' : 'Eligible requests'} aria-busy={loading} className="min-w-0 rounded-sm border border-rule bg-white">
        {loading ? <p className="px-6 py-8 text-sm text-muted" role="status">Loading swap requests…</p>
          : requests.length > 0 ? requests.map((request) => (
            <RequestRow key={entityId(request)} request={request} own={own} busy={busy || refreshing} onAction={(action) => {
              setActionError('');
              setDialog(action);
            }} />
          )) : (
            <div className="grid justify-items-center gap-3 px-5 py-12 text-center">
              <ArrowLeftRight aria-hidden="true" className="size-6 text-indigo-600" />
              <h2 className="font-serif text-2xl font-semibold text-indigo-600">
                {own ? 'No open swap requests' : 'No eligible requests'}
              </h2>
              {blockedReason && <p className="max-w-md text-muted">{blockedReason}</p>}
            </div>
          )}
      </section>

      <ConfirmDialog
        open={Boolean(dialog)}
        title={completing ? 'Complete schedule swap?' : 'Withdraw swap request?'}
        confirmLabel={completing ? 'Complete swap' : 'Withdraw request'}
        confirmVariant={completing ? 'primary' : 'danger'}
        loading={busy}
        error={actionError}
        onCancel={() => setDialog(null)}
        onConfirm={confirmAction}
        compact
      >
        {completing
          ? `You’ll move into ${groupLabel(dialog.request.currentGroup)} and exchange your whole weekly schedule. Any other open requests tied to your current schedule will be revoked.`
          : 'This closes the request. Your assigned schedule stays the same.'}
      </ConfirmDialog>
    </div>
  );
}
