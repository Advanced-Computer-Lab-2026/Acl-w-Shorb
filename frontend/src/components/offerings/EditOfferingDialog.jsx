// Req 25: update an offering's instructors and eligible groups. Term and course identify the
// offering and cannot change; publication status changes only through Publish / Unpublish.
import { useState } from 'react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import InstructorsEditor from './InstructorsEditor';
import EligibleGroupsEditor from './EligibleGroupsEditor';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import useKnownInstructors from '../../hooks/useKnownInstructors';
import { toProblem } from '../../utils/errorMessage';
import { toInstructorRows, validateInstructors, instructorsPayload } from './offeringForm';

export default function EditOfferingDialog({
  offering, onClose, onSaved, onError,
}) {
  const [instructors, setInstructors] = useState(() => toInstructorRows(offering.instructors));
  const [groups, setGroups] = useState(() => offering.eligibleGroups.map(({ major, semester }) => ({ major, semester })));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const known = useKnownInstructors(offering._id);

  const submit = async () => {
    const instructorErrors = validateInstructors(instructors, known);
    setErrors(instructorErrors);
    if (Object.keys(instructorErrors).length) return;

    setSaving(true);
    setProblem(null);
    try {
      const { message } = await courseOfferingApi.update(offering._id, {
        instructors: instructorsPayload(instructors), eligibleGroups: groups,
      });
      await onSaved(message); // resolves once the page shows the saved data
    } catch (err) {
      setProblem(toProblem(err, 'Could not save the offering.'));
      setSaving(false);
      onError?.(); // the page may be out of date (e.g. another admin changed it): refresh it
    }
  };

  return (
    <Dialog
      open
      title={`Edit ${offering.courseCode} offering`}
      description="Change who teaches this offering and which major / semester groups it is for."
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Saving...">Save changes</Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />
      <InstructorsEditor value={instructors} onChange={setInstructors} errors={errors} known={known} />
      <EligibleGroupsEditor value={groups} onChange={setGroups} />
    </Dialog>
  );
}
