// Req 75-78: the slots of ONE course in an advising draft. For each component the course needs (lecture,
// tutorial, lab) it shows the assigned slot and every other slot with remaining seats and clashes, and lets the
// Advisor / Coordinator assign (76), change (77) or remove (78) it. The server re-checks clashes and seats.
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import SlotOptionsTable from './SlotOptionsTable';
import { scheduleApi } from '../../api/scheduleApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { fullSlotTitle } from '../../utils/slotOptions';
import errorMessage from '../../utils/errorMessage';

const DONE = { assigned: 'assigned', changed: 'changed', removed: 'removed' };

export default function ManageSlotsDialog({ scheduleId, item, onClose, onChanged }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(''); // key of the button that is saving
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

  // Runs one change; the server answers with the refreshed slots, so the tables update without a reload.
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

  return (
    <Dialog
      open
      size="2xl"
      title={`Manage slots: ${item.courseCode}`}
      description={item.courseName || undefined}
      busy={Boolean(busy)}
      onClose={onClose}
      footer={<Button variant="secondary" disabled={Boolean(busy)} onClick={onClose}>Done</Button>}
    >
      {state.loading && (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-600"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading slots…</p>
      )}
      {state.error && (
        <div className="space-y-3">
          <Alert>{state.error}</Alert>
          <Button variant="secondary" onClick={() => { setState({ loading: true, error: '', data: null }); setReloadKey((key) => key + 1); }}>Try again</Button>
        </div>
      )}
      {data && (
        <div className="space-y-6">
          {data.problem && <Alert variant="warning">{data.problem}</Alert>}
          <Alert>{feedback.error}</Alert>
          <Alert variant="success">{feedback.message}</Alert>
          {!data.components.length && <p className="text-sm text-gray-600">This course has no lecture, tutorial or lab hours in the catalogue.</p>}
          {data.components.map((component) => {
            const name = labelFor(COMPONENT_LABELS, component.type);
            return (
              <section key={component.type} aria-labelledby={`slots-${component.type}`} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id={`slots-${component.type}`} className="font-semibold text-gray-900">{name}</h3>
                  <p className={`text-sm ${component.assigned ? 'text-gray-500' : 'font-medium text-amber-700'}`}>
                    {component.assigned ? 'Assigned' : 'Not assigned yet'}
                    {component.requiredMeetings ? ` · ${component.requiredMeetings} meeting${component.requiredMeetings === 1 ? '' : 's'} a week` : ''}
                  </p>
                </div>
                {!component.assigned && !component.alternatives.length ? (
                  <p className="rounded-lg border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500">
                    This course&apos;s offering has no {name.toLowerCase()} slots.
                  </p>
                ) : (
                  <SlotOptionsTable
                    courseCode={data.courseCode}
                    current={component.assigned}
                    alternatives={component.alternatives}
                    caption={`${name} slots of ${data.courseCode}`}
                    actionHeader="Action"
                    renderAction={(slot, { current, reason }) => (current ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!data.editable || Boolean(busy)}
                        loading={busy === `remove-${component.type}`}
                        aria-label={`Remove ${fullSlotTitle(data.courseCode, slot)}`}
                        onClick={() => remove(component.type, slot)}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!data.editable || Boolean(reason) || Boolean(busy)}
                        loading={busy === slot.id}
                        title={reason === 'Full' ? 'No seats left' : reason === 'Clashes' ? 'Clashes with the schedule' : undefined}
                        aria-label={`${component.assigned ? 'Change to' : 'Assign'} ${fullSlotTitle(data.courseCode, slot)}`}
                        onClick={() => assign(component.type, slot)}
                      >
                        {component.assigned ? 'Change' : 'Assign'}
                      </Button>
                    ))}
                  />
                )}
              </section>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
