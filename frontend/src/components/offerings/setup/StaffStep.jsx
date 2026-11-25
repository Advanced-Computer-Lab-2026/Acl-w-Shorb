// Step 3, Req 22 / 25: the doctors and TAs who teach the offering. Doctors teach lectures, TAs tutorials and labs.
// Only the people added here can be given classes (lectures need a doctor, tutorials and labs a TA). Saved when moving on.
import { useImperativeHandle, useState } from 'react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import useInstructorAccounts from '../../../hooks/useInstructorAccounts';
import { toProblem } from '../../../utils/errorMessage';
import { ProblemText } from '../../ui/ProblemAlert';
import InstructorsEditor from '../InstructorsEditor';
import { instructorsPayload, toInstructorRows, validateInstructors } from '../offeringForm';
import { courseSlotTypes } from '../../../constants/courseOfferings';
import { StepHeading } from '../../ui/StepRail';

const keyOf = (rows) => rows.map((r) => r.instructorId || r.fullName).sort().join(',');

export default function StaffStep({
  ref, offering, readOnly, onSaved,
}) {
  const accounts = useInstructorAccounts();
  const [rows, setRows] = useState(() => toInstructorRows(offering.instructors));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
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
    try {
      const { message } = await courseOfferingApi.update(offering._id, { instructors: instructorsPayload(rows) });
      await onSaved(message);
      return true;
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
    </div>
  );
}
