// Step 3, Req 22 / 25: the doctors and TAs who teach the offering. Doctors teach lectures, TAs tutorials and labs.
// Only the people added here can be given classes (lectures need a doctor, tutorials and labs a TA). Saved when moving on.
import { useImperativeHandle, useRef, useState } from 'react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import useInstructorAccounts from '../../../hooks/useInstructorAccounts';
import { toProblem } from '../../../utils/errorMessage';
import { ProblemText } from '../../ui/ProblemAlert';
import InstructorsEditor from '../InstructorsEditor';
import { instructorsPayload, toInstructorRows, validateInstructors } from '../offeringForm';
import { OFFERING_STATUS, courseSlotTypes, slotName } from '../../../constants/courseOfferings';
import ConfirmDialog from '../../ui/ConfirmDialog';
import { StepHeading } from '../../ui/StepRail';

const keyOf = (rows) => rows.map((r) => r.instructorId || r.fullName).sort().join(',');

const sameInstructor = (a, b) => (a?.instructorId && b?.instructorId
  ? String(a.instructorId) === String(b.instructorId)
  : Boolean(a?.email) && a.email.toLowerCase() === b?.email?.toLowerCase());

/** Req 25: the slots taught by someone who was on the offering and is no longer in `rows` (backend slotsLosingTheirInstructor). */
const slotsLosingTheirInstructor = (offering, rows) => offering.sections.filter((s) => (s.instructor?.instructorId || s.instructor?.email)
  && offering.instructors.some((i) => sameInstructor(i, s.instructor))
  && !rows.some((r) => sameInstructor(r, s.instructor)));

export default function StaffStep({
  ref, offering, readOnly, onSaved,
}) {
  const accounts = useInstructorAccounts();
  const [rows, setRows] = useState(() => toInstructorRows(offering.instructors));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  // Removing someone from a draft also deletes the classes they teach, once the Administrator confirms it.
  const [confirmSlots, setConfirmSlots] = useState(null);
  const answer = useRef(null);
  const dirty = keyOf(rows) !== keyOf(toInstructorRows(offering.instructors));

  const types = courseSlotTypes(offering.course);
  const needs = [
    types.includes('lecture') && !rows.some((r) => r.kind === 'doctor') && 'a doctor for the lectures',
    (types.includes('tutorial') || types.includes('lab')) && !rows.some((r) => r.kind === 'ta') && `a TA for the ${types.filter((t) => t !== 'lecture').join(' and ')}s`,
  ].filter(Boolean);

  const save = async () => {
    if (!dirty) return true;
    const found = validateInstructors(rows);
    setErrors(found);
    if (Object.keys(found).length) return false;
    setProblem(null);
    const orphaned = offering.status === OFFERING_STATUS.DRAFT ? slotsLosingTheirInstructor(offering, rows) : [];
    if (orphaned.length) {
      const confirmed = await new Promise((resolve) => { answer.current = resolve; setConfirmSlots(orphaned); });
      setConfirmSlots(null);
      if (!confirmed) return false;
    }
    try {
      const body = { instructors: instructorsPayload(rows) };
      if (orphaned.length) body.removeTaughtSlots = true;
      const { message } = await courseOfferingApi.update(offering._id, body);
      await onSaved(message);
      // The setup page shows a returned string instead of "Teaching staff saved.", so deleted classes are named.
      return orphaned.length ? message : true;
    } catch (err) {
      setProblem(toProblem(err, 'Could not save the teaching staff.'));
      return false;
    }
  };
  useImperativeHandle(ref, () => ({ isDirty: () => dirty, save }));

  return (
    <div className="space-y-8">
      <StepHeading title="Teaching staff">
        Doctors teach the lectures and TAs teach the tutorials and labs. Only the people added here can be given classes.
      </StepHeading>
      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}
      <InstructorsEditor value={rows} onChange={(next) => { setRows(next); setErrors({}); setProblem(null); }} errors={errors} accounts={accounts} disabled={readOnly} />
      {needs.length > 0 && <p className="text-sm text-muted">Still needed: {needs.join(' and ')}.</p>}
      <ConfirmDialog
        compact
        open={Boolean(confirmSlots)}
        title={confirmSlots?.length === 1 ? `Delete ${slotName(confirmSlots[0])}?` : `Delete ${confirmSlots?.length} classes?`}
        confirmLabel="Delete and save"
        onConfirm={() => answer.current?.(true)}
        onCancel={() => answer.current?.(false)}
      >
        <span className="block">Removed staff still teach {confirmSlots?.length === 1 ? 'this class' : 'these classes'}.</span>
        <span className="mt-3 block divide-y divide-rule border-y border-rule">
          {confirmSlots?.map((s) => (
            <span key={s._id} className="flex justify-between gap-4 py-2">
              <span className="text-ink">{slotName(s)}</span>
              <span>{s.instructor.fullName}</span>
            </span>
          ))}
        </span>
        <span className="mt-3 block">To keep one, cancel and assign it to someone else first.</span>
      </ConfirmDialog>
    </div>
  );
}
