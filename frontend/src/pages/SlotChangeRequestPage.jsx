import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Info } from 'lucide-react';
import Alert from '../components/ui/Alert';
import OxfordButton from '../components/ui/OxfordButton';
import FullPageLoader from '../components/FullPageLoader';
import GuidedSlotChangeRequest, { GuidedSlotChangeReceipt } from '../components/student/GuidedSlotChangeRequest';
import SlotChangeSchedule from '../components/student/SlotChangeSchedule';
import SlotChangeHistory from '../components/student/SlotChangeHistory';
import useSlotChangeRequests from '../hooks/useSlotChangeRequests';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import useAuth from '../context/useAuth';
import { entityId, getDeadlineStatus } from '../utils/schedule';
import { hasPendingSlotRequest } from '../utils/slotChanges';
import { scheduleApi } from '../api/scheduleApi';
import { termApi } from '../api/termApi';
import { createSlotChangeRequest } from '../api/slotChangeApi';
import { SCHEDULE_STATES } from '../constants/student';
import { SLOT_CHANGE_STATUS } from '../constants/slotChanges';
import errorMessage from '../utils/errorMessage';

const timeZone = 'Africa/Cairo';
const dateBlock = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone });
const dateLabel = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone });

function DeadlineBanner({ closed, deadline, term, headingRef }) {
  const dayMonth = deadline && dateBlock.formatToParts(new Date(deadline));
  return (
    <section className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-rule border-l-[3px] bg-white px-4 py-3 sm:px-5 ${closed ? 'border-l-maroon' : 'border-l-indigo-600'}`}>
      {dayMonth && (
        <div aria-hidden="true" className="min-w-12 shrink-0 border-r border-rule pr-3 text-center text-indigo-600 sm:pr-4">
          <span className="block font-serif text-[2rem] font-semibold leading-none tabular-nums">{dayMonth.find((part) => part.type === 'day')?.value}</span>
          <span className="text-xs font-semibold uppercase tracking-wide">{dayMonth.find((part) => part.type === 'month')?.value}</span>
        </div>
      )}
      <div className="min-w-0 flex-1 basis-48">
        <h2 ref={headingRef} tabIndex={closed ? -1 : undefined} className="text-sm font-semibold text-ink">
          {closed ? 'Advising deadline has passed' : 'Slot-change requests are open'}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {closed ? 'You can still view your timetable and existing requests.' : 'Submit while your schedule is ready for student review.'}
        </p>
      </div>
      <div className="text-sm">
        <p className={`font-semibold ${closed ? 'text-maroon' : 'text-indigo-600'}`}>{closed ? 'Closed' : 'Open for submission'}</p>
        {(term?.name || deadline) && (
          <p className="mt-1 text-muted">
            {term?.name}{term?.name && deadline && ' · '}
            {deadline && <>{closed ? 'Closed on ' : 'Submit by '}<time dateTime={deadline}>{dateLabel.format(new Date(deadline))} Cairo time</time></>}
          </p>
        )}
      </div>
    </section>
  );
}

function scheduleUnavailableReason(schedule) {
  if (!schedule) return 'Your advising schedule will appear here once it is ready for student review.';
  return 'You can request a change once your advising schedule is ready for student review.';
}

const isDeadlineConflict = (error) => error?.response?.status === 409
  && /advising deadline has passed/i.test(error.response.data?.message || '');

const initialAvailability = { schedule: null, term: null, error: '', loading: true };

export default function SlotChangeRequestPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const historyTab = params.get('tab');
  const historyVisible = historyTab === 'history' || historyTab === 'pending';
  const workflowTermId = entityId(user?.workflow?.term);
  const history = useSlotChangeRequests();
  const [{ schedule, term, error: loadError, loading }, setAvailability] = useState(initialAvailability);
  const [loadVersion, setLoadVersion] = useState(0);
  const [deadlineRejected, setDeadlineRejected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const statusHeading = useRef(null);
  const historyToggle = useRef(null);
  const historyPanel = useRef(null);
  const deadline = term?.advisingClosesAt ?? term?.advisingDeadline;
  const { isKnown, isPassed, refreshDeadline } = useDeadlineStatus(deadline);

  useEffect(() => {
    const controller = new AbortController();
    async function loadAvailability() {
      let failureMessage = 'Could not load your schedule.';
      try {
        const scheduleValue = await scheduleApi.getMySchedule('', { signal: controller.signal }).catch((requestError) => {
          if (requestError.response?.status === 404) return null;
          throw requestError;
        });
        if (controller.signal.aborted) return;
        failureMessage = 'Could not load the advising deadline.';
        const termId = entityId(scheduleValue?.term) || workflowTermId;
        const termValue = termId
          ? await termApi.getById(termId)
          : await termApi.getCurrent().catch((requestError) => {
            if (requestError.response?.status === 404) return null;
            throw requestError;
          });
        if (controller.signal.aborted) return;
        const cutoff = termValue?.advisingClosesAt ?? termValue?.advisingDeadline;
        const invalidDeadline = termValue && termValue.advisingOpen !== false && !getDeadlineStatus(cutoff).isKnown;
        refreshDeadline();
        setAvailability({ schedule: scheduleValue, term: termValue, error: invalidDeadline ? failureMessage : '', loading: false });
      } catch (requestError) {
        if (controller.signal.aborted) return;
        setAvailability({ schedule: null, term: null, error: errorMessage(requestError, failureMessage), loading: false });
      }
    }
    loadAvailability();
    return () => controller.abort();
  }, [loadVersion, refreshDeadline, workflowTermId]);

  const closed = deadlineRejected || term?.advisingOpen === false || isPassed;
  const scheduleProcessed = schedule?.state === SCHEDULE_STATES.PROCESSED;
  const canRequest = !loadError && schedule?.kind === 'advising'
    && schedule.state === SCHEDULE_STATES.READY_FOR_REVIEW && isKnown && !closed;

  useEffect(() => {
    if (!loading && !canRequest) statusHeading.current?.focus();
  }, [canRequest, closed, loadError, loading]);

  useEffect(() => {
    if (!loading && historyVisible && document.activeElement !== historyToggle.current) {
      historyPanel.current?.querySelector('#slot-history-title')?.focus();
    }
  }, [historyVisible, loading]);

  function showHistory(tab) {
    const nextParams = new URLSearchParams(params);
    if (tab) nextParams.set('tab', tab);
    else nextParams.delete('tab');
    setParams(nextParams, { replace: true, preventScrollReset: true });
  }

  function retrySchedule() {
    setAvailability(initialAvailability);
    setDeadlineRejected(false);
    setError('');
    setLoadVersion((version) => version + 1);
  }

  async function submit({ itemId, section, note }) {
    if (!canRequest || submitting || history.loading || history.error || history.withdrawingId
      || getDeadlineStatus(deadline, refreshDeadline()).isPassed
      || hasPendingSlotRequest(history.requests, schedule.scheduleId, itemId, section.type, section.meetingId)) return;

    setSubmitting(true);
    setError('');
    try {
      const request = await createSlotChangeRequest({
        scheduleItemId: itemId, componentType: section.type,
        meetingId: section.meetingId || undefined, preferenceNote: note.trim() || undefined,
      });
      const newRequest = { ...request, scheduleId: schedule.scheduleId, scheduleItemId: itemId, term, response: null };
      history.addRequest(newRequest);
      setReceipt(newRequest);
      if (historyVisible) showHistory('pending');
    } catch (requestError) {
      if (isDeadlineConflict(requestError)) {
        setDeadlineRejected(true);
      } else {
        setError(errorMessage(requestError, 'Could not submit your request. Try again.'));
        if ([404, 409].includes(requestError.response?.status)) {
          setLoadVersion((version) => version + 1);
          await history.refresh();
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <FullPageLoader />;

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-6 pb-8">
      <header className="space-y-2">
        <h1 ref={!canRequest && !closed ? statusHeading : undefined} tabIndex={!canRequest && !closed ? -1 : undefined} className="font-serif text-[2rem] font-semibold leading-tight text-ink sm:text-[2.375rem]">
          {canRequest || closed ? 'Request a slot change' : loadError ? 'Couldn’t load slot-change requests' : 'Slot changes are unavailable'}
        </h1>
        {canRequest && <p className="max-w-prose text-muted">Request a change to one assigned lecture, tutorial, or lab.</p>}
      </header>

      {(canRequest || closed) && (
        <DeadlineBanner closed={closed} deadline={isKnown && !deadlineRejected ? deadline : null} term={term} headingRef={closed ? statusHeading : undefined} />
      )}

      {!canRequest && !closed && !loadError && scheduleProcessed && (
        <Alert variant="notice" icon={Info}>
          <p className="text-base font-semibold">Your advising schedule has already been processed.</p>
          <p className="mt-1 text-muted">You can still review your existing slot-change requests below.</p>
        </Alert>
      )}

      {!canRequest && !closed && (loadError || !scheduleProcessed) && (
        <div className="space-y-3 border-t border-rule pt-4">
          <p role={loadError ? 'alert' : 'status'} className={loadError ? 'text-maroon' : 'text-muted'}>
            {loadError || scheduleUnavailableReason(schedule)}
          </p>
          <OxfordButton variant="secondary" onClick={retrySchedule}>{loadError ? 'Try again' : 'Check availability again'}</OxfordButton>
        </div>
      )}

      {receipt && (
        <GuidedSlotChangeReceipt request={history.requests.find((request) => entityId(request) === entityId(receipt)) || receipt}
          canRequest={canRequest} onNewRequest={() => setReceipt(null)} />
      )}
      {canRequest && !receipt && (
        <GuidedSlotChangeRequest key={schedule.scheduleId} schedule={schedule} history={history} submitting={submitting}
          error={error} onSubmit={submit} onClearError={() => setError('')} />
      )}
      {!canRequest && Boolean(schedule?.events?.length) && <SlotChangeSchedule events={schedule.events} />}

      <div className="rounded-sm border border-rule bg-white">
        <button ref={historyToggle} type="button"
          className="flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-indigo-600 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-600 sm:px-6"
          aria-expanded={historyVisible} aria-controls="slot-change-history" onClick={() => {
            const hasPending = history.requests.some((request) => request.status === SLOT_CHANGE_STATUS.PENDING);
            showHistory(historyVisible ? null : hasPending ? 'pending' : 'history');
          }}>
          {historyVisible ? 'Hide existing requests' : 'View existing requests'}
          <ChevronDown size={16} aria-hidden="true" className={historyVisible ? 'rotate-180' : undefined} />
        </button>
        <div id="slot-change-history" ref={historyPanel} hidden={!historyVisible} className="border-t border-rule p-4 sm:p-6">
          {historyVisible && (
            <SlotChangeHistory history={history} submitting={submitting} tab={historyTab} onTabChange={showHistory} feedback={feedback}
              onWithdrawn={(id) => {
                if (entityId(receipt) === id) setReceipt(null);
                showHistory('history');
                setFeedback({ id, message: 'Request withdrawn. Your assigned slot has not changed.' });
              }} />
          )}
        </div>
      </div>
    </div>
  );
}
