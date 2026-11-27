// Req 47 + 48: the comparison and decision of a PENDING slot-change request (see components/requests/RequestReview.jsx).
// Compare the student's current slot with every alternative of the same course component (meetings,
// remaining seats, timetable clashes) and pick the exact replacement; then approve it, or reject.
// Both decisions take an optional response note.
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import ConfirmDialog from '../ui/ConfirmDialog';
import { textLinkClass } from '../ui/oxford';
import SlotOptionsTable from '../slots/SlotOptionsTable';
import { DecisionActions, DecisionForm, DecisionProblem, RecordRow, RecordSheet, ReviewFooter } from '../requests/RequestReview';
import { approveSlotChangeRequest, getSlotChangeAlternatives, rejectSlotChangeRequest } from '../../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { fullSlotTitle, slotTitle } from '../../utils/slotOptions';
import errorMessage from '../../utils/errorMessage';

const NOTE_LIMIT = 2000; // E.SLOT_CHANGE_LIMITS.RESPONSE_NOTE on the backend

// leadingRows: the page's own sheet rows (Student's note); history: the page's history, shown beside the buttons.
export default function SlotChangeDecisionPanel({ request, onDecided, leadingRows, history }) {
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
  const component = labelFor(COMPONENT_LABELS, request.componentType).toLowerCase();

  async function decide() {
    setSaving(true);
    setActionError('');
    const payload = { responseNote: note.trim() || undefined };
    try {
      if (confirming === 'approve') await approveSlotChangeRequest(request.id, { ...payload, approvedSectionId: selectedId });
      else await rejectSlotChangeRequest(request.id, payload);
      setConfirming(null);
      onDecided(confirming === 'approve' ? `Slot change approved: ${fullSlotTitle(data.courseCode, selected)}.` : 'Slot change rejected. The student keeps their current slot.');
    } catch (error) {
      setActionError(errorMessage(error, 'The decision could not be saved. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <RecordSheet>
        {leadingRows}
        <RecordRow label={`Replacement ${component}`}>
          {state.loading && <p role="status" className="text-muted">Loading slot alternatives…</p>}
          {state.error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">
              {state.error}
              <button type="button" className={textLinkClass} onClick={() => { setState({ loading: true, error: '', data: null }); setReloadKey((key) => key + 1); }}>Try again</button>
            </p>
          )}
          {data && <>
            {data.problem && <p role="alert" className="font-semibold text-maroon">{data.problem} You can still reject this request.</p>}
            <SlotOptionsTable
              courseCode={data.courseCode}
              current={data.current}
              alternatives={data.alternatives}
              caption={`Current ${component} and replacement options by study group`}
              compact
              nameHeader={labelFor(COMPONENT_LABELS, request.componentType)}
              noun={component}
              onSelect={data.problem ? undefined : (slot) => setSelectedId(slot.id)}
              isHighlighted={(slot) => String(slot.id) === String(selectedId)}
              renderAction={(slot, { current, reason }) => (current ? null : (
                <input
                  type="radio"
                  name="replacement-slot"
                  className="h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed"
                  aria-label={`Select ${fullSlotTitle(data.courseCode, slot)}`}
                  checked={String(slot.id) === String(selectedId)}
                  disabled={Boolean(reason) || Boolean(data.problem)}
                  onChange={() => setSelectedId(slot.id)}
                  onClick={(event) => event.stopPropagation()}
                />
              ))}
            />
            {!data.alternatives.length && <p className="text-muted">There is no other {component} slot for {data.courseCode}, so this request can only be rejected.</p>}
          </>}
        </RecordRow>
  
        <RecordRow label="Response note">
          <DecisionForm
            note={note}
            onNote={setNote}
            noteMax={NOTE_LIMIT}
            inNoteRow
          />
          <DecisionProblem>{!confirming && actionError}</DecisionProblem>
        </RecordRow>
      </RecordSheet>

      <ReviewFooter
        history={history}
        actions={(
          <DecisionActions
            onReject={() => { setActionError(''); setConfirming('reject'); }}
            onApprove={() => { setActionError(''); setConfirming('approve'); }}
            rejectLabel="Reject request"
            approveLabel={selected ? `Approve ${slotTitle(data.courseCode, selected)}` : 'Approve selected slot'}
            approveDisabled={!selected || Boolean(data?.problem)}
            rejectDisabled={!data && !state.error}
          />
        )}
      />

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
    </>
  );
}
