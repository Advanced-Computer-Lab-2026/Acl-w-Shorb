// Draft building on the student's schedule page: mandatory courses (Req 63, 64) and the bachelor project (Req 60).
// Shows why nothing can be changed (deadline passed, schedule not a draft, Advisor outside the advising system)
// before the user tries, instead of only after the server refuses.
import { useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import useAdvisingDraft from '../../hooks/useAdvisingDraft';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import MandatoryCoursesPanel from './MandatoryCoursesPanel';
import BachelorProjectPanel from './BachelorProjectPanel';
import RemovalRequestDialog from './RemovalRequestDialog';
import EligibleCoursesPanel from '../student/EligibleCoursesPanel';
import { formatCairoDate, pairCandidates } from '../../utils/advising';

export default function AdvisingDraftTools({
  student, termId, scheduleId, scheduleItems = [], scheduleState, onScheduleChanged,
}) {
  const { user } = useAuth();
  const draft = useAdvisingDraft(student._id, termId);
  const [removalCourse, setRemovalCourse] = useState(null);
  const [success, setSuccess] = useState('');

  if (draft.loading && !draft.mandatory) {
    return <div role="status" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-6 py-6 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading mandatory courses…</div>;
  }
  if (draft.error && !draft.mandatory) {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-5 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
        <p>{draft.error}</p>
        <Button variant="secondary" icon={RefreshCw} onClick={draft.retry}>Try again</Button>
      </div>
    );
  }

  const { profile, mandatory } = draft;
  const isAdvisor = user.role === ROLES.ADVISOR;
  const member = user.role === ROLES.COORDINATOR || (isAdvisor && Boolean(user.advising?.isMember));
  const open = mandatory.term.advisingOpen;
  // Req 62-64: the server refuses every draft change and removal request for a student who is not enrolled.
  const enrolled = profile.student.enrollmentStatus !== 'inactive';
  const editableState = !scheduleState || scheduleState === 'draft';
  // Req 62-64: changes need an open advising period and an Advisor in the advising system (or a Coordinator).
  const canEdit = member && open && enrolled && editableState && mandatory.allowance.defined;
  // Req 64: Advisors only, and never on a processed schedule.
  const canRequestRemoval = isAdvisor && member && open && enrolled && scheduleState !== 'processed';

  let notice = '';
  if (!enrolled) notice = `${student.fullName} is not actively enrolled, so no schedule can be built and no removal can be requested.`;
  else if (!open) notice = `The advising deadline for ${mandatory.term.name} passed on ${formatCairoDate(profile.term.advisingDeadline)}, so the draft and its mandatory courses can no longer be changed.`;
  else if (!member) notice = 'You are not in the advising system, so you can view this draft but not change it.';
  else if (scheduleState === 'ready_for_review') notice = `The schedule is ready for student review, so courses cannot be added.${isAdvisor ? ' You can still request a mandatory-course removal.' : ''}`;
  else if (!mandatory.allowance.defined) notice = 'No credit-hour allowance is defined for this student\'s semester. Ask an administrator to add it to the settings.';

  const changed = (message) => {
    setSuccess(message);
    draft.reload();
    onScheduleChanged?.();
  };

  return (
    <div className="space-y-5">
      {notice && <Alert variant="notice">{notice}</Alert>}
      <Alert variant="success" icon={CheckCircle2}>{success}</Alert>
      <MandatoryCoursesPanel
        studentId={student._id}
        termId={termId}
        data={mandatory}
        canEdit={canEdit}
        canRequestRemoval={canRequestRemoval}
        onAdded={changed}
        onRequestRemoval={(course) => { setSuccess(''); setRemovalCourse(course); }}
      />
      <BachelorProjectPanel
        studentId={student._id}
        termId={termId}
        profile={profile}
        mandatory={mandatory}
        canEdit={canEdit}
        onAdded={changed}
      />
      {/* Req 70: the server only lists eligible courses for users who can build the draft. */}
      {member && scheduleState === 'draft' && scheduleId && (
        <EligibleCoursesPanel
          studentId={student._id}
          scheduleId={scheduleId}
          scheduleItems={scheduleItems}
          canEdit={canEdit}
          onChanged={changed}
        />
      )}
      {removalCourse && (
        <RemovalRequestDialog
          course={removalCourse}
          student={student}
          termId={termId}
          termName={mandatory.term.name}
          pairOptions={pairCandidates(mandatory.courses, mandatory.schedule?.items, removalCourse.courseId)}
          onClose={() => setRemovalCourse(null)}
          onSent={(message) => { setRemovalCourse(null); changed(message); }}
        />
      )}
    </div>
  );
}
