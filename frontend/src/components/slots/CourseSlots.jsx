// Req 75-78 inline (the Slots step of the schedule builder): the slots of ONE course in an advising draft. For each
// component the course needs (lecture, tutorial, lab): once a slot is set, one line with it and Remove (78);
// otherwise the compact slot table (as on the slot-change page) by study group, with seats left and clashes, where
// choosing a slot assigns it (76). Changing a slot is Remove, then choosing another (77). The server re-checks clashes and seats.
import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import SlotOptionsTable from './SlotOptionsTable';
import { scheduleApi } from '../../api/scheduleApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { cohortLabel, fullSlotTitle, slotName, unavailableReason } from '../../utils/slotOptions';
import { meetingTime } from '../../utils/slotChanges';
import errorMessage from '../../utils/errorMessage';
import { textLinkClass } from '../ui/oxford';

const DONE = { assigned: 'assigned', changed: 'changed', removed: 'removed' };
const quietLink = `${textLinkClass.replace('text-indigo-600', 'text-muted hover:text-ink')} !min-h-0 !font-normal`;

export default function CourseSlots({ scheduleId, item, onChanged }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(''); // key of the slot or component being saved
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  useEffect(() => {
    const controller = new AbortController();
    scheduleApi.getItemSlots(scheduleId, item.id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, error: '', data }); })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, error: errorMessage(error, 'The slots could not be loaded.'), data: null });
      });
    return () => controller.abort();
  }, [scheduleId, item.id, reloadKey]);

  const { data } = state;

  // One change at a time; the server answers with the refreshed slots, so the tables update without a reload.
  async function run(key, request, describe) {
    setBusy(key);
    setFeedback({ error: '', message: '' });
    try {
      const result = await request();
      setState({ loading: false, error: '', data: result });
      setFeedback({ error: '', message: describe(result.action) });
      onChanged();
    } catch (error) {
      setFeedback({ error: errorMessage(error, 'The slot could not be saved. Try again.'), message: '' });
    } finally {
      setBusy('');
    }
  }
  const assign = (type, slot) => run(slot.id, () => scheduleApi.assignItemSlot(scheduleId, item.id, type, slot.id),
    (action) => `${fullSlotTitle(data.courseCode, slot)} ${DONE[action] || 'saved'}.`);
  const remove = (type, slot) => run(`remove-${type}`, () => scheduleApi.removeItemSlot(scheduleId, item.id, type),
    () => `${fullSlotTitle(data.courseCode, slot)} removed.`);

  if (state.loading) return <p role="status" className="flex items-center gap-2 text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading slots…</p>;
  if (state.error) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">
        {state.error}
        <button type="button" className={`${textLinkClass} !min-h-0`} onClick={() => { setState({ loading: true, error: '', data: null }); setReloadKey((key) => key + 1); }}>Try again</button>
      </p>
    );
  }

  const canChoose = data.editable && !busy;
  // The group to open first: the one the course's other slots are in (lecture, tutorial and lab usually share a
  // study group), else the first group with a free slot. One click then picks the slot.
  const siblingGroups = data.components.map((component) => cohortLabel(component.assigned?.cohort)).filter(Boolean);
  const openFirst = (alternatives) => {
    const free = alternatives.filter((slot) => !unavailableReason(slot));
    const sibling = free.find((slot) => siblingGroups.includes(cohortLabel(slot.cohort)));
    return cohortLabel((sibling || free[0])?.cohort) ?? undefined;
  };
  return (
    <div className="space-y-6">
      {data.problem && <p role="alert" className="font-semibold text-maroon">{data.problem}</p>}
      {feedback.error && <p role="alert" className="font-semibold text-maroon">{feedback.error}</p>}
      {feedback.message && <p role="status" className="font-semibold text-emerald-800">{feedback.message}</p>}
      {!data.components.length && <p className="text-muted">This course has no lecture, tutorial or lab hours in the catalogue.</p>}
      {data.components.map((component) => {
        const name = labelFor(COMPONENT_LABELS, component.type);
        return (
          <section key={component.type} aria-label={`${name} of ${data.courseCode}`} className="space-y-2">
            {component.assigned ? (
              // Set: one line with the chosen slot; Remove brings the choices back.
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-sm bg-indigo-50 px-4 py-3">
                <h4 className="w-20 shrink-0 font-semibold text-ink">{name}</h4>
                <Check aria-label="Assigned" className="h-4 w-4 shrink-0 text-emerald-700" />
                <span className="font-semibold text-ink">{slotName(component.assigned)}</span>
                <span className="min-w-0 text-ink">
                  {[
                    cohortLabel(component.assigned.cohort),
                    component.assigned.meetings.map((meeting) => [meetingTime(meeting), meeting.room].filter(Boolean).join(' · ')).join(', '),
                    component.assigned.instructor,
                  ].filter(Boolean).join(' · ')}
                </span>
                {data.editable && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => remove(component.type, component.assigned)} className={`${quietLink} ml-auto`}>
                    {busy === `remove-${component.type}` ? 'Removing…' : 'Remove'}<span className="sr-only"> {fullSlotTitle(data.courseCode, component.assigned)}</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h4 className="font-semibold text-ink">{name}</h4>
                  <p className="text-sm text-muted">Not assigned yet</p>
                </div>
                {!component.alternatives.length ? (
                  <p className="text-muted">No {name.toLowerCase()} slots are offered.</p>
                ) : (
                  <SlotOptionsTable
                    // Re-opened on the right group when another component of the course is set.
                    key={siblingGroups.join('|')}
                    compact
                    courseCode={data.courseCode}
                    alternatives={component.alternatives}
                    defaultOpenKey={openFirst(component.alternatives)}
                    caption={`${name} slots of ${data.courseCode} by study group`}
                    nameHeader={name}
                    onSelect={canChoose ? (slot) => assign(component.type, slot) : undefined}
                    isHighlighted={(slot) => busy === slot.id}
                    renderAction={(slot, { reason }) => (
                      <input
                        type="radio"
                        name={`slot-${item.id}-${component.type}`}
                        className="h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed"
                        aria-label={`Assign ${fullSlotTitle(data.courseCode, slot)}`}
                        checked={false}
                        disabled={!canChoose || Boolean(reason)}
                        onChange={() => assign(component.type, slot)}
                        onClick={(event) => event.stopPropagation()}
                      />
                    )}
                  />
                )}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
