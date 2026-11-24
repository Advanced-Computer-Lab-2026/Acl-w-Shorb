import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import PageShell from '../components/PageShell';
import FullPageLoader from '../components/FullPageLoader';
import SlotChangeSchedule from '../components/student/SlotChangeSchedule';
import Button from '../components/ui/Button';
import { SelectField } from '../components/ui/FormFields';
import SlotComponentChoices from '../components/student/SlotComponentChoices';
import SlotChangeHistory from '../components/student/SlotChangeHistory';
import useSlotChangeRequests from '../hooks/useSlotChangeRequests';
import { entityId, getDeadlineStatus, scheduleItems } from '../utils/schedule';
import { meetingChoices, selectableEvents } from '../utils/slotMeetingSelection';
import { hasPendingSlotRequest } from '../utils/slotChanges';
import { scheduleApi } from '../api/scheduleApi';
import { termApi } from '../api/termApi';
import { createSlotChangeRequest } from '../api/slotChangeApi';
import { SCHEDULE_STATES } from '../constants/student';
import { PREFERENCE_NOTE_LIMIT, SLOT_CHANGE_STATUS } from '../constants/slotChanges';
import errorMessage from '../utils/errorMessage';

function courseLabel(item) {
  const code = item.courseCode || item.course?.code || 'Course';
  const name = item.courseName || item.course?.name;
  return name ? `${code} · ${name}` : code;
}

function formatDeadline(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}

function isDeadlineConflict(error) {
  return error?.response?.status === 409
    && /advising deadline has passed/i.test(error.response.data?.message || '');
}

export default function SlotChangeRequestPage() {
  const history = useSlotChangeRequests();
  const [schedule, setSchedule] = useState(null);
  const [deadline, setDeadline] = useState(null);
  const [deadlineRejected, setDeadlineRejected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [requestTab, setRequestTab] = useState('pending');
  const [requestHistoryVisible, setRequestHistoryVisible] = useState(false);
  const [scheduleItemId, setScheduleItemId] = useState('');
  const [meetingValue, setMeetingValue] = useState('');
  const [preferenceNote, setPreferenceNote] = useState('');
  const [referenceTime, setReferenceTime] = useState(Date.now);
  const [loadVersion, setLoadVersion] = useState(0);
  const deadlineHeadingRef = useRef(null);
  const requestHistoryRef = useRef(null);
  const preferenceNoteRef = useRef(null);

  useEffect(() => {
    let ignore = false;
    async function loadAvailability() {
      const [scheduleResult] = await Promise.allSettled([scheduleApi.getMySchedule()]);
      if (ignore) return;
      const scheduleValue = scheduleResult.status === 'fulfilled' ? scheduleResult.value : null;
      const deadlineRequest = scheduleValue?.term
        ? termApi.getById(scheduleValue.term)
        : termApi.getCurrent();
      const [termResult] = await Promise.allSettled([deadlineRequest]);
      if (ignore) return;
      setSchedule(scheduleValue);
      // Match the deadline to the schedule term used when the backend validates a request.
      if (termResult.status === 'fulfilled') {
        setDeadline(termResult.value?.advisingClosesAt ?? termResult.value?.advisingDeadline);
        setDeadlineRejected(false);
      } else {
        setDeadline(null);
      }
      const messages = [];
      if (scheduleResult.status === 'rejected' && scheduleResult.reason.response?.status !== 404) {
        messages.push(errorMessage(scheduleResult.reason, 'Could not load your schedule.'));
      }
      if (termResult.status === 'rejected') messages.push(errorMessage(termResult.reason, 'Could not load the advising deadline.'));
      setLoadError(messages.join(' '));
      setReferenceTime(Date.now());
      setLoading(false);
    }
    loadAvailability();
    return () => { ignore = true; };
  }, [loadVersion]);

  const deadlineStatus = getDeadlineStatus(deadline, referenceTime);
  const deadlinePassed = deadlineStatus.isPassed || deadlineRejected;
  const deadlineLabel = formatDeadline(deadline);
  const passedDeadlineLabel = deadlineStatus.isPassed ? deadlineLabel : null;
  useEffect(() => {
    if (!deadlineStatus.isKnown || deadlinePassed) return undefined;
    const remaining = deadlineStatus.timestamp - Date.now();
    const timeout = window.setTimeout(() => setReferenceTime(Date.now()), Math.min(Math.max(remaining + 50, 0), 2_147_483_647));
    return () => window.clearTimeout(timeout);
  }, [deadlineStatus.isKnown, deadlinePassed, deadlineStatus.timestamp, referenceTime]);
  useEffect(() => {
    if (!requestHistoryVisible) return;
    const section = requestHistoryRef.current;
    section?.scrollIntoView({ block: 'start' });
    section?.querySelector('#slot-history-title')?.focus({ preventScroll: true });
  }, [requestHistoryVisible]);
  useEffect(() => {
    const textarea = preferenceNoteRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [composerOpen, preferenceNote]);

  const items = useMemo(() => scheduleItems(schedule).filter((item) => item.state !== 'revoked'), [schedule]);
  const selectedItem = items.find((item) => entityId(item) === scheduleItemId);
  const availableSections = meetingChoices(selectedItem);
  const currentSection = availableSections.find((section) => section.value === meetingValue);
  const componentType = currentSection?.type || '';
  const events = useMemo(() => selectableEvents(schedule?.events || [], items), [schedule, items]);
  const highlightedEvent = events.find((event) => event.slotChoice?.itemId === scheduleItemId && event.slotChoice?.value === meetingValue);
  const isPending = (type, meetingId) => hasPendingSlotRequest(history.requests, schedule?.scheduleId, scheduleItemId, type, meetingId);
  const duplicate = componentType && isPending(componentType, currentSection?.meetingId);
  const scheduleReady = schedule?.state === SCHEDULE_STATES.READY_FOR_REVIEW;
  const canRequest = scheduleReady && deadlineStatus.isKnown && !deadlinePassed;
  const busy = submitting || Boolean(history.withdrawingId);
  const requestUnavailableReason = !canRequest && !loading && !loadError
    ? !schedule
      ? 'No advising schedule is available yet. You can request a change after your schedule is ready for review.'
      : schedule.state === SCHEDULE_STATES.PROCESSED
        ? 'Your schedule has been processed. You can no longer submit a new slot-change request.'
        : !scheduleReady
          ? 'You can submit a slot-change request after your schedule is ready for student review.'
          : 'The advising deadline is unavailable. Retry loading it before submitting a request.'
    : '';
  const canRetryAvailability = !schedule || schedule.state !== SCHEDULE_STATES.PROCESSED || !deadlineStatus.isKnown;

  useEffect(() => {
    if (!loading && (deadlinePassed || loadError || !canRequest)) deadlineHeadingRef.current?.focus();
  }, [deadlinePassed, loadError, loading, canRequest]);

  function handleOpenComposer() {
    if (!canRequest) return;
    setError('');
    setComposerOpen(true);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const currentDeadline = getDeadlineStatus(deadline);
    if (!selectedItem || !currentSection || !canRequest || duplicate || busy || history.loading || history.error || currentDeadline.isPassed) {
      setReferenceTime(Date.now());
      return;
    }
    setSubmitting(true);
    setError('');
    setFeedback(null);
    try {
      const request = await createSlotChangeRequest({
        scheduleItemId, componentType, meetingId: currentSection.meetingId || undefined, preferenceNote: preferenceNote.trim() || undefined,
      });
      history.addRequest({
        ...request,
        scheduleId: schedule.scheduleId,
        scheduleItemId,
        term: null,
        response: null,
      });
      setFeedback({ id: entityId(request), message: 'Request sent for review. Your assigned slot has not changed.' });
      setRequestTab('pending');
      setComposerOpen(false);
      setScheduleItemId('');
      setMeetingValue('');
      setPreferenceNote('');
    } catch (err) {
      if (isDeadlineConflict(err)) {
        setDeadlineRejected(true);
        setComposerOpen(false);
        setReferenceTime(Date.now());
        retrySchedule();
      } else {
        setError(errorMessage(err, 'Could not send your slot-change request. Your note has been kept. Try again.'));
      }
      if (err.response?.status === 409) await history.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function retrySchedule() {
    setLoading(true);
    setLoadError('');
    setError('');
    setLoadVersion((version) => version + 1);
  }

  function handleViewRequests() {
    if (requestHistoryVisible) {
      setRequestHistoryVisible(false);
      return;
    }
    const hasPendingRequests = history.requests.some((request) => request.status === SLOT_CHANGE_STATUS.PENDING);
    setRequestTab(hasPendingRequests ? 'pending' : 'history');
    setRequestHistoryVisible(true);
  }

  const requestHistory = (
    <SlotChangeHistory
      history={history}
      submitting={submitting}
      tab={requestTab}
      onTabChange={setRequestTab}
      feedback={feedback}
      onWithdrawn={(id) => {
        setRequestTab('history');
        setFeedback({ id, message: 'Request withdrawn. Your assigned slot has not changed.' });
      }}
    />
  );
  const requestHistoryToggle = (
    <button
      type="button"
      aria-expanded={requestHistoryVisible}
      aria-controls="slot-change-history"
      onClick={handleViewRequests}
      className="inline-flex text-sm font-semibold text-indigo-700 underline underline-offset-4 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
    >
      {requestHistoryVisible ? 'Hide existing requests' : 'View existing requests'}
    </button>
  );
  const requestHistoryPanel = (
    <div id="slot-change-history" ref={requestHistoryRef} hidden={!requestHistoryVisible}>
      {requestHistoryVisible && requestHistory}
    </div>
  );

  if (loading) return <FullPageLoader />;

  if (deadlinePassed) {
    return (
      <div className="min-w-0 space-y-4">
        <header className="space-y-3">
          <Link
            to="/student"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 transition-colors hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Student home
          </Link>
          <h1
            ref={deadlineHeadingRef}
            tabIndex={-1}
            className="font-serif text-4xl font-semibold leading-tight text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
          >
            Deadline has passed
          </h1>
          <p className="max-w-2xl text-base leading-6 text-gray-600">
            {passedDeadlineLabel
              ? `You can no longer submit a slot-change request for this term. The advising deadline passed on ${passedDeadlineLabel}.`
              : 'The advising deadline has passed. You can no longer submit a slot-change request for this term.'}
            {' '}You can still view existing requests, and pending requests can still be withdrawn.
          </p>
          {requestHistoryToggle}
        </header>
        {requestHistoryPanel}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-w-0 space-y-4">
        <header className="space-y-3">
          <Link
            to="/student"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 transition-colors hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Student home
          </Link>
          <h1
            ref={deadlineHeadingRef}
            tabIndex={-1}
            className="font-serif text-4xl font-semibold leading-tight text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
          >
            Couldn’t load slot-change requests
          </h1>
          <p role="alert" className="max-w-2xl text-base leading-6 text-red-700">{loadError}</p>
          <Button variant="secondary" onClick={retrySchedule}>Try again</Button>
          {requestHistoryToggle}
        </header>
        {requestHistoryPanel}
      </div>
    );
  }

  if (!canRequest) {
    return (
      <div className="min-w-0 space-y-4">
        <header className="space-y-3">
          <Link
            to="/student"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 transition-colors hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Student home
          </Link>
          <h1
            ref={deadlineHeadingRef}
            tabIndex={-1}
            className="font-serif text-4xl font-semibold leading-tight text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
          >
            Slot changes are unavailable
          </h1>
          {deadlineStatus.isKnown && (
            <p className="text-sm font-medium text-gray-700">The advising deadline is still open until {deadlineLabel}.</p>
          )}
          <p role="status" className="max-w-2xl text-base leading-6 text-gray-600">{requestUnavailableReason}</p>
          {canRetryAvailability && <Button variant="secondary" onClick={retrySchedule}>Check availability again</Button>}
          {requestHistoryToggle}
        </header>
        {requestHistoryPanel}
      </div>
    );
  }

  return (
    <PageShell compact title="Slot-change requests" description="Request a different lecture, tutorial, or lab and track your advisor or coordinator's response." backTo="/student" backLabel="Back to student home" actions={!composerOpen ? <Button onClick={handleOpenComposer} disabled={busy}>Request a change</Button> : null}>
      <div className="min-w-0 space-y-4 [&_button]:shadow-none motion-reduce:[&_button]:transition-none">
        {error && !(composerOpen && canRequest) && <p role="alert" className="border-y border-red-200 py-3 text-sm leading-6 text-red-700">{error}</p>}
        {!(composerOpen && canRequest) && requestHistory}
        {composerOpen && canRequest && (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section aria-labelledby="new-slot-request-title" className="min-w-0">
          <div className="flex flex-col justify-between gap-2 border-b border-gray-200 pb-3">
            <div>
              <h2 id="new-slot-request-title" className="text-lg font-semibold text-gray-900">Request a slot change</h2>
              <p className="mt-1 max-w-prose text-sm leading-5 text-gray-600">Choose one assigned lecture, tutorial, or lab for review.</p>
            </div>
            {!loading && schedule && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm leading-5">
                <p className="font-medium text-gray-600">Advising deadline</p>
                <p className="font-semibold tabular-nums text-gray-900">{deadlineLabel || 'Unavailable'}</p>
              </div>
            )}
          </div>
          <div className="py-4">
                <form onSubmit={handleSubmit} className="min-w-0 space-y-4 [&_select]:py-2 [&_button]:py-2 [&_button]:text-sm">
                  <fieldset disabled={!canRequest || busy} className="grid min-w-0 gap-4">
                    <legend className="sr-only">Slot-change request details</legend>
                    <div className="min-w-0 space-y-3">
                      <SelectField label="Course" autoFocus value={scheduleItemId} required placeholder="Select a course" options={items.map((item) => ({ value: entityId(item), label: courseLabel(item) }))} onChange={(value) => { setScheduleItemId(value); setMeetingValue(''); setError(''); }} />
                      <SlotComponentChoices sections={availableSections} value={meetingValue} onChange={(value) => { setMeetingValue(value); setError(''); }} isPending={isPending} />
                      {duplicate && <p role="status" className="border-y border-amber-200 py-3 text-sm leading-6 text-amber-900">You already have a pending request covering this meeting. Return to Pending requests to view it or withdraw it before sending another.</p>}
                    </div>
                    <div className="min-w-0 space-y-2">
                      <label htmlFor="slot-preference" className="block text-sm font-semibold text-gray-700">Preference note <span className="font-normal text-gray-500">(optional)</span></label>
                      <textarea ref={preferenceNoteRef} id="slot-preference" aria-describedby="slot-preference-hint slot-preference-count" value={preferenceNote} onChange={(event) => setPreferenceNote(event.target.value)} maxLength={PREFERENCE_NOTE_LIMIT} rows={3} placeholder="For example: I prefer a Tuesday group or a morning slot." className="block w-full resize-none overflow-hidden rounded-md border border-gray-200 bg-white px-3 py-2 text-sm leading-5 text-gray-900 caret-indigo-600 placeholder:text-sm placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100" />
                      <div className="flex flex-wrap justify-between gap-1 text-xs leading-5 text-gray-500">
                        <p id="slot-preference-hint">Mention a preferred group or day.</p>
                        <p id="slot-preference-count" className="tabular-nums">{preferenceNote.length}/{PREFERENCE_NOTE_LIMIT}</p>
                      </div>
                    </div>
                  </fieldset>
                  {history.error && canRequest && <div className="space-y-2"><Button variant="secondary" onClick={history.refresh} loading={history.loading}>Refresh requests</Button><p className="text-sm text-gray-600">Refresh your requests before sending a new one, so existing pending requests can be checked.</p></div>}
                  {error && <p role="alert" className="border-y border-red-200 py-3 text-sm text-red-700">{error}</p>}
                  <div className="flex flex-col gap-3 border-t border-gray-100 pt-3">
                    <p className="max-w-prose text-xs leading-5 text-gray-500">Your advisor or coordinator selects any replacement.<br className="hidden sm:block" /> Sending a request does not change your assigned slot.</p>
                    <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-3"><Button variant="secondary" disabled={busy} onClick={() => setComposerOpen(false)}>Cancel</Button><Button type="submit" loading={submitting} loadingText="Sending request…" disabled={!canRequest || !currentSection || duplicate || busy || history.loading || Boolean(history.error)}>Submit</Button></div>
                  </div>
                </form>
          </div>
        </section>
        <SlotChangeSchedule events={events} highlightedEvent={highlightedEvent} isEventDisabled={(event) => busy || !event.slotChoice || hasPendingSlotRequest(history.requests, schedule?.scheduleId, event.slotChoice.itemId, event.slotChoice.type, event.slotChoice.meetingId)} onEventClick={(event) => {
          if (busy || !event.slotChoice || hasPendingSlotRequest(history.requests, schedule?.scheduleId, event.slotChoice.itemId, event.slotChoice.type, event.slotChoice.meetingId)) return;
          setScheduleItemId(event.slotChoice.itemId);
          setMeetingValue(event.slotChoice.value);
          setError('');
        }} />
        </div>
        )}

      </div>
    </PageShell>
  );
}
