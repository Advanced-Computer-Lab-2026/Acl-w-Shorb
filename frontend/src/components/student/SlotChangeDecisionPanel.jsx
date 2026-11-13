// Req 47 + 48: shown on a PENDING slot-change request. The reviewer compares the student's current slot with every
// alternative of the same course component (meetings, remaining seats, timetable clashes), picks the exact
// replacement and approves, or rejects. Both decisions take an optional response note.
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { TextAreaField } from '../ui/FormFields';
import CapacityBar from '../offerings/CapacityBar';
import { approveSlotChangeRequest, getSlotChangeAlternatives, rejectSlotChangeRequest } from '../../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { meetingLabel } from '../../utils/slotChanges';
import errorMessage from '../../utils/errorMessage';

const NOTE_LIMIT = 2000; // E.SLOT_CHANGE_LIMITS.RESPONSE_NOTE on the backend

function slotTitle(courseCode, slot) {
  return `${courseCode} ${slot.label || `${labelFor(COMPONENT_LABELS, slot.type)} ${slot.groupNumber}`}`;
}

function cohortLabel(cohort) {
  return cohort ? `${cohort.major} ${cohort.semester} · Group ${cohort.studyGroup}` : null;
}

// Two cohorts can both have a "Tut 3", so confirmations name the cohort and first meeting too.
function fullSlotTitle(courseCode, slot) {
  const extra = [cohortLabel(slot.cohort), slot.meetings[0] && meetingLabel(slot.meetings[0])].filter(Boolean).join(', ');
  return `${slotTitle(courseCode, slot)}${extra ? ` (${extra})` : ''}`;
}

// Why an alternative cannot be chosen, or null when it can.
function unavailableReason(slot) {
  if (slot.remainingSeats <= 0) return 'Full';
  if (slot.clashes.length) return 'Clashes';
  return null;
}

function SlotRow({ courseCode, slot, current = false, selected, onSelect }) {
  const reason = current ? null : unavailableReason(slot);
  const title = slotTitle(courseCode, slot);
  return (
    <tr className={current ? 'bg-indigo-50/60' : selected ? 'bg-green-50' : undefined}>
      <td className="px-4 py-3 align-top">
        {current ? <Badge color="indigo">Current</Badge> : (
          <input
            type="radio"
            name="replacement-slot"
            className="h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed"
            aria-label={`Select ${title}`}
            checked={selected}
            disabled={Boolean(reason)}
            onChange={() => onSelect(slot.id)}
          />
        )}
      </td>
      <td className="px-4 py-3 align-top">
        <p className="font-medium text-gray-900">{title}</p>
        {cohortLabel(slot.cohort) && <p className="text-xs text-gray-500">{cohortLabel(slot.cohort)}</p>}
        {slot.instructor && <p className="text-xs text-gray-500">{slot.instructor}</p>}
      </td>
      <td className="px-4 py-3 align-top text-sm text-gray-700">
        {slot.meetings.map((meeting, index) => <p key={index} className="whitespace-nowrap">{meetingLabel(meeting)}</p>)}
      </td>
      <td className="px-4 py-3 align-top">
        <CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingSeats} />
      </td>
      <td className="px-4 py-3 align-top text-sm">
        {slot.clashes.length ? (
          <ul className="space-y-1 text-red-700">
            {slot.clashes.map((clash) => <li key={`${clash.with}-${clash.when}`}>{clash.with} · {clash.when}</li>)}
          </ul>
        ) : <span className="text-green-700">No clashes</span>}
        {reason === 'Full' && <p className="mt-1 font-medium text-red-700">No seats left</p>}
      </td>
    </tr>
  );
}

export default function SlotChangeDecisionPanel({ request, onDecided }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [selectedId, setSelectedId] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(null); // 'approve' | 'reject' | null
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  // Loads (and on "Try again" reloads) the comparison. State is only set when the request settles.
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeAlternatives(request.id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, error: '', data }); })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, error: errorMessage(error, 'Could not load the slot alternatives.'), data: null });
      });
    return () => controller.abort();
  }, [request.id, reloadKey]);

  const { data } = state;
  const selected = data?.alternatives.find((slot) => String(slot.id) === String(selectedId));
  const noteError = note.length > NOTE_LIMIT ? `Keep the note under ${NOTE_LIMIT} characters.` : '';
  const component = labelFor(COMPONENT_LABELS, request.componentType).toLowerCase();

  async function decide() {
    setSaving(true);
    setActionError('');
    const payload = { responseNote: note.trim() || undefined };
    try {
      if (confirming === 'approve') await approveSlotChangeRequest(request.id, { ...payload, approvedSectionId: selectedId });
      else await rejectSlotChangeRequest(request.id, payload);
      setConfirming(null);
      onDecided();
    } catch (error) {
      setActionError(errorMessage(error, 'The decision could not be saved. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="decision-title" className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div>
        <h2 id="decision-title" className="text-lg font-semibold text-gray-900">Compare and decide</h2>
        <p className="mt-1 text-sm leading-6 text-gray-500">
          Every {component} slot of {request.course.code}, with remaining seats and clashes with the rest of the student&apos;s schedule.
          Select the exact replacement to approve.
        </p>
      </div>

      {state.loading && <p role="status" className="text-sm text-gray-600">Loading slot alternatives...</p>}
      {state.error && (
        <div className="space-y-3">
          <Alert>{state.error}</Alert>
          <Button variant="secondary" onClick={() => { setState({ loading: true, error: '', data: null }); setReloadKey((key) => key + 1); }}>Try again</Button>
        </div>
      )}

      {data && <>
        {data.problem && <Alert variant="warning">{data.problem} You can still reject this request.</Alert>}
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-left">
            <caption className="sr-only">Current slot and alternatives</caption>
            <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-500">
              <tr>
                <th scope="col" className="w-20 px-4 py-3">Select</th>
                <th scope="col" className="px-4 py-3">Slot</th>
                <th scope="col" className="px-4 py-3">Meets</th>
                <th scope="col" className="px-4 py-3">Seats</th>
                <th scope="col" className="px-4 py-3">Clashes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.current && <SlotRow courseCode={data.courseCode} slot={data.current} current />}
              {data.alternatives.map((slot) => (
                <SlotRow
                  key={slot.id}
                  courseCode={data.courseCode}
                  slot={slot}
                  selected={String(slot.id) === String(selectedId)}
                  onSelect={setSelectedId}
                />
              ))}
            </tbody>
          </table>
        </div>
        {!data.alternatives.length && (
          <p className="text-sm text-gray-600">There is no other {component} slot for {data.courseCode}, so this request can only be rejected.</p>
        )}

        <TextAreaField
          label="Response note (optional)"
          rows={3}
          value={note}
          onChange={setNote}
          error={noteError}
          hint={`${note.length}/${NOTE_LIMIT}`}
          placeholder="Explain the decision to the student"
        />

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" icon={X} disabled={Boolean(noteError)} onClick={() => { setActionError(''); setConfirming('reject'); }}>
            Reject request
          </Button>
          <Button icon={Check} disabled={!selected || Boolean(data.problem) || Boolean(noteError)} onClick={() => { setActionError(''); setConfirming('approve'); }}>
            Approve selected slot
          </Button>
        </div>
      </>}

      <ConfirmDialog
        open={Boolean(confirming)}
        title={confirming === 'approve' ? 'Approve this slot change?' : 'Reject this slot change?'}
        confirmLabel={confirming === 'approve' ? 'Approve' : 'Reject'}
        confirmVariant={confirming === 'approve' ? 'primary' : 'danger'}
        icon={confirming === 'approve' ? Check : X}
        loading={saving}
        error={actionError}
        onConfirm={decide}
        onCancel={() => setConfirming(null)}
      >
        {confirming === 'approve' && selected
          ? `The student moves from ${data.current ? fullSlotTitle(data.courseCode, data.current) : 'the current slot'} to ${fullSlotTitle(data.courseCode, selected)}. One seat is released and one is taken.`
          : 'The student keeps their current slot.'}
      </ConfirmDialog>
    </section>
  );
}
