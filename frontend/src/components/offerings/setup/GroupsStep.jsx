// Step 2, Req 22 / 25: the major and semester groups that take the course in this term. Starts from the course's
// catalogue placements. Saved when the Administrator moves on (the page calls save() through `ref`).
import { useImperativeHandle, useState } from 'react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import { toProblem } from '../../../utils/errorMessage';
import { ProblemText } from '../../ui/ProblemAlert';
import EligibleGroupsEditor from '../EligibleGroupsEditor';
import { StepHeading } from '../../ui/StepRail';

const keyOf = (groups) => groups.map((g) => `${g.major}|${g.semester}`).sort().join(',');

export default function GroupsStep({
  ref, offering, readOnly, onSaved,
}) {
  const [groups, setGroups] = useState(() => offering.eligibleGroups.map(({ major, semester }) => ({ major, semester })));
  const [problem, setProblem] = useState(null);
  const dirty = keyOf(groups) !== keyOf(offering.eligibleGroups);

  const save = async () => {
    if (!dirty) return true;
    setProblem(null);
    try {
      const { message } = await courseOfferingApi.update(offering._id, { eligibleGroups: groups });
      await onSaved(message);
      return true;
    } catch (err) {
      setProblem(toProblem(err, 'Could not save the groups.'));
      return false;
    }
  };
  useImperativeHandle(ref, () => ({ isDirty: () => dirty, save }));

  return (
    <div className="space-y-8">
      <StepHeading title="Who takes it">
        Students in these groups can be scheduled into {offering.courseCode}. They start from the catalogue; change them if this term is different.
      </StepHeading>
      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}
      <EligibleGroupsEditor value={groups} onChange={(next) => { setGroups(next); setProblem(null); }} disabled={readOnly} />
    </div>
  );
}
