import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Info } from 'lucide-react';
import AssignedSlot from './AssignedSlot';
import SlotChangeSchedule from './SlotChangeSchedule';
import OxfordButton from '../ui/OxfordButton';
import StepRail from '../ui/StepRail';
import { controlClass, fieldLabelClass } from '../ui/oxford';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { schedulePeriodForTime } from '../../constants/schedulePeriods';
import { PREFERENCE_NOTE_LIMIT, SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_LABELS } from '../../constants/slotChanges';
import { entityId, scheduleItems } from '../../utils/schedule';
import { meetingChoices, selectableEvents } from '../../utils/slotMeetingSelection';
import { hasPendingSlotRequest, meetingLabel } from '../../utils/slotChanges';

const STEPS = [
  { key: 'slot', label: 'Choose an assigned slot', description: 'Select the exact lecture, tutorial, or lab meeting you want to change.' },
  { key: 'note', label: 'Add a preference note', description: 'Tell your advisor or coordinator what would work better for you.' },
  { key: 'review', label: 'Review and submit', description: 'Check your selected meeting and note before sending the request.' },
];

function SlotDetails({ course, componentType, slot, note }) {
  return (
    <div className="rounded-sm border border-rule bg-canvas p-4">
      <p className="text-sm font-semibold text-indigo-600">{course?.code || 'Course'}</p>
      {course?.name && <p className="mt-1 break-words font-serif text-xl font-semibold text-ink">{course.name}</p>}
      <dl className="mt-3 grid gap-3 border-t border-rule pt-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div><dt className="text-muted">Component</dt><dd className="mt-1 font-semibold text-ink">{labelFor(COMPONENT_LABELS, componentType)}</dd></div>
        <div><dt className="text-muted">Assigned slot</dt><dd className="mt-1"><AssignedSlot slot={slot} /></dd></div>
        {note !== undefined && (
          <div className="border-t border-rule pt-3 sm:col-span-2">
            <dt className="font-semibold text-ink">Preference note</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words text-muted">{note || 'No note provided.'}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export function GuidedSlotChangeReceipt({ request, canRequest, onNewRequest }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <section aria-labelledby="slot-request-receipt" className="space-y-4 rounded-sm border border-rule bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="slot-request-receipt" ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold text-ink">Request submitted</h2>
          <p role="status" className="mt-1 flex items-start gap-2 text-sm text-muted">
            <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-indigo-600" />
            {request.status === SLOT_CHANGE_STATUS.PENDING
              ? 'Pending staff review. Your assigned slot stays the same while the request is reviewed.'
              : `Current status: ${labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}. View existing requests for the decision details.`}
          </p>
        </div>
        {canRequest && <OxfordButton variant="secondary" onClick={onNewRequest}>Request another change</OxfordButton>}
      </div>
      <SlotDetails course={request.course} componentType={request.componentType} slot={request.currentSlot} note={request.preferenceNote || ''} />
    </section>
  );
}

export default function GuidedSlotChangeRequest({ schedule, history, submitting, error, onSubmit, onClearError }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [selection, setSelection] = useState(null);
  const [note, setNote] = useState('');
  const heading = useRef(null);
  const previousStep = useRef(0);
  const items = scheduleItems(schedule).filter((item) => item.state !== 'revoked');
  const itemId = selection?.itemId;
  const selectedItem = items.find((item) => entityId(item) === itemId);
  const selectedSection = selection && meetingChoices(selectedItem).find((section) => section.meetings?.length
    && (selection.meetingId ? section.meetingId === selection.meetingId : section.value === selection.value));
  const busy = submitting || Boolean(history.withdrawingId);
  const pending = (choice) => hasPendingSlotRequest(history.requests, schedule.scheduleId, choice.itemId, choice.type, choice.meetingId);
  const duplicate = selectedSection && pending({ ...selectedSection, itemId });
  const step = STEPS[stepIndex];
  const choosingSlot = step.key === 'slot';
  const review = step.key === 'review';
  const canContinue = Boolean(selectedSection) && !duplicate;
  const events = choosingSlot ? selectableEvents(schedule.events || [], items) : [];
  const offPeriodEvents = events.filter((event) => event.slotChoice && !schedulePeriodForTime(event.startTime));
  const highlightedEvent = events.find(({ slotChoice }) => slotChoice && selectedSection
    && slotChoice.itemId === itemId && slotChoice.value === selectedSection.value);

  useEffect(() => {
    if (previousStep.current === stepIndex) return;
    previousStep.current = stepIndex;
    heading.current?.focus();
  }, [stepIndex]);

  const goTo = (index) => {
    if (busy || (index > stepIndex && !canContinue)) return;
    onClearError();
    setStepIndex(index);
  };

  const isEventDisabled = ({ slotChoice }) => busy || !slotChoice || pending(slotChoice);
  const selectSlot = (event) => {
    if (isEventDisabled(event)) return;
    setSelection(event.slotChoice);
    onClearError();
    setStepIndex(1);
  };

  const rail = (
    <StepRail
      steps={STEPS.map((entry, index) => ({ ...entry, locked: index > stepIndex, done: index < stepIndex }))}
      current={step.key}
      onSelect={(key) => goTo(STEPS.findIndex((entry) => entry.key === key))}
      disabled={busy}
      orientation="vertical"
    />
  );

  return (
    <section className="grid min-w-0 items-start gap-4 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-6" aria-labelledby="slot-wizard-title">
      <div>
        <details className="border-y border-rule xl:hidden">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-indigo-600">All steps</summary>
          {rail}
        </details>
        <div className="hidden xl:block">{rail}</div>
      </div>

      <div className="min-w-0 space-y-4 rounded-sm border border-rule bg-white p-4 sm:p-6">
        <p className="text-sm font-semibold text-muted">Step {stepIndex + 1} of {STEPS.length}</p>
        <div className="h-1 bg-indigo-50" aria-hidden="true">
          <div className="h-full bg-indigo-600" style={{ width: `${(stepIndex + 1) / STEPS.length * 100}%` }} />
        </div>
        <div className="space-y-1">
          <h2 id="slot-wizard-title" ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold text-ink">{step.label}</h2>
          <p className="text-sm text-muted">{step.description}</p>
        </div>

        {choosingSlot && (
          <>
            <SlotChangeSchedule events={events} highlightedEvent={highlightedEvent} isEventDisabled={isEventDisabled} onEventClick={selectSlot} />
            {offPeriodEvents.length > 0 && (
              <section aria-labelledby="other-slot-meetings" className="space-y-2">
                <h3 id="other-slot-meetings" className="text-sm font-semibold text-ink">Meetings outside timetable periods</h3>
                {offPeriodEvents.map((event) => (
                  <OxfordButton key={`${event.slotChoice.itemId}:${event.slotChoice.value}`} variant="secondary" disabled={isEventDisabled(event)} onClick={() => selectSlot(event)}>
                    {event.courseCode} · {labelFor(COMPONENT_LABELS, event.type)} · {meetingLabel(event)}
                  </OxfordButton>
                ))}
              </section>
            )}
          </>
        )}

        {!choosingSlot && selectedSection && (
          <SlotDetails
            course={{ code: selectedItem.courseCode || selectedItem.course?.code, name: selectedItem.courseName || selectedItem.course?.name }}
            componentType={selectedSection.type}
            slot={selectedSection}
            note={review ? note.trim() : undefined}
          />
        )}
        {step.key === 'note' && (
          <div>
            <label htmlFor="slot-preference" className={fieldLabelClass}>Preference note <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="slot-preference" className={`${controlClass()} mt-1 resize-y py-2`} value={note} rows={4}
              maxLength={PREFERENCE_NOTE_LIMIT} onChange={(event) => setNote(event.target.value)}
              aria-describedby="slot-preference-hint slot-preference-count" />
            <div className="mt-1 flex flex-wrap justify-between gap-2 text-sm text-muted">
              <p id="slot-preference-hint">For example, mention a preferred group or day.</p>
              <p id="slot-preference-count" className="tabular-nums">{note.length}/{PREFERENCE_NOTE_LIMIT}</p>
            </div>
          </div>
        )}
        {(step.key === 'note' || review) && (
          <p className="flex items-start gap-3 rounded-sm bg-indigo-50 p-3 text-sm text-indigo-600">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Staff will review your request. Your assigned slot changes only if a replacement is approved.
          </p>
        )}

        {duplicate && <p role="status" className="text-sm font-semibold text-maroon">A request is already pending for this meeting. Choose another meeting or view the pending request.</p>}
        {review && history.error && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-maroon">{history.error}</p>
            <OxfordButton variant="secondary" onClick={history.refresh}>Refresh requests</OxfordButton>
          </div>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-maroon">{error}</p>}
        {!choosingSlot && <div className="flex flex-wrap justify-between gap-3 border-t border-rule pt-4">
          <OxfordButton variant="secondary" onClick={() => goTo(stepIndex - 1)} disabled={busy}>Back</OxfordButton>
          <div className="ml-auto">
            {review ? (
              <OxfordButton loading={submitting} loadingText="Submitting…" disabled={busy || !canContinue || history.loading || Boolean(history.error)}
                onClick={() => onSubmit({ itemId, section: selectedSection, note })}>Submit request</OxfordButton>
            ) : (
              <OxfordButton onClick={() => goTo(stepIndex + 1)} disabled={busy || !canContinue}>Review request</OxfordButton>
            )}
          </div>
        </div>}
      </div>
    </section>
  );
}
