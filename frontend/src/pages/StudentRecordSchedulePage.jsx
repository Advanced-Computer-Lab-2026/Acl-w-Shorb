// A student's Schedule tab (Req 58-82), laid out like the admin record pages: one toolbar row on the canvas (view
// switch on the left; group, version and the actions that move the schedule on, on the right), then each view on
// white sheets. "Edit courses and slots" in the toolbar opens the Courses view while the draft can be edited.
import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, Loader2, Pencil, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import errorMessage, { errorDetails } from '../utils/errorMessage';
import { canWorkInAdvising } from '../utils/advising';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
import AdvisingDraftTools from '../components/advising/AdvisingDraftTools';
import { StatusFilter } from '../components/requests/RequestList';
import ScheduleValidationPanel from '../components/student/ScheduleValidationPanel';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Dialog from '../components/ui/Dialog';
import Button from '../components/ui/OxfordButton';
import { SelectField } from '../components/ui/FormFields';
import { controlClass, textLinkClass } from '../components/ui/oxford';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import StudentPendingSlotChanges from '../components/student/StudentPendingSlotChanges';
import '../components/ui/DataCard.css';

const STATE_LABELS = {
  draft: 'Draft',
  ready_for_review: 'Ready for student review',
  processed: 'Processed',
};

const CLOSED_DIALOG = { open: false, loading: false, error: '' };
const EMPTY_REOPEN = { open: false, reason: '', error: '', saving: false };

// The server's message plus the list of problems it sent in `details` (R80–R82).
function describeFailure(requestError, fallback) {
  const message = errorMessage(requestError, fallback);
  const details = errorDetails(requestError);
  return details.length ? `${message} ${details.join(' ')}` : message;
}

export default function StudentRecordSchedulePage() {
  const { user } = useAuth();
  const { student, canViewSchedulingPreferences, canBuildAdvisingSchedule, refreshStudent } = useOutletContext();
  const canViewSlotChanges = student.studentType === STUDENT_TYPES.ADVISING && (
    user.role === ROLES.COORDINATOR || (user.role === ROLES.ADVISOR && String(student.assignedAdvisor?._id || student.assignedAdvisor) === String(user._id))
  );
  const [scheduleId, setScheduleId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, schedules: [], schedule: null, error: '' });
  const [action, setAction] = useState({ loading: false, error: '', message: '' });
  const [readyDialog, setReadyDialog] = useState(CLOSED_DIALOG);
  const [editDialog, setEditDialog] = useState(CLOSED_DIALOG);
  const [processDialog, setProcessDialog] = useState(CLOSED_DIALOG);
  const [reopen, setReopen] = useState(EMPTY_REOPEN);
  const [success, setSuccess] = useState('');
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const { schedules = [] } = await scheduleApi.getStudentScheduleVersions(student._id, { signal: controller.signal });
        const preferredSchedule = schedules.find((item) => item.state === 'draft') || schedules[0];
        const selectedId = scheduleId || preferredSchedule?._id;
        const schedule = selectedId ? await scheduleApi.getMySchedule(student._id, {
          signal: controller.signal, params: { scheduleId: selectedId },
        }) : null;
        if (!controller.signal.aborted) setResult({ loading: false, schedules, schedule, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ loading: false, schedules: [], schedule: null, error: errorMessage(error, 'The schedule could not be loaded.') });
      }
    }
    load();
    return () => controller.abort();
  }, [student._id, scheduleId, attempt]);

  const openDraft = async () => {
    setAction({ loading: true, error: '', message: '' });
    try {
      const response = await scheduleApi.createOrResumeAdvisingDraft(student._id);
      setScheduleId(response.schedule._id);
      setAction({
        loading: false,
        error: '',
        message: response.created ? 'Draft created and saved.' : 'Resuming the saved draft.',
      });
    } catch (requestError) {
      setAction({ loading: false, error: errorMessage(requestError, 'The draft schedule could not be opened.'), message: '' });
    }
  };

  const { loading, schedules, schedule, error } = result;
  const hasDraft = schedules.some((item) => item.state === 'draft');
  // An Advisor removed from the advising system can still view the schedule, but every change is refused (403).
  const canWork = canWorkInAdvising(user);
  const isAdvisingStaff = student.studentType === 'advising'
    && schedule?.kind === 'advising'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role)
    && canWork;
  const canMarkReady = isAdvisingStaff && schedule?.state === 'draft';
  const canProcess = isAdvisingStaff && schedule?.state === 'ready_for_review';
  const canReopen = isAdvisingStaff && schedule?.state === 'processed';

  // Reloads the version list and the selected schedule so state and dates come from the server.
  const reloadAfterAction = async (message) => {
    setSuccess(message);
    setResult((previous) => ({ ...previous, loading: true, error: '' }));
    setAttempt((value) => value + 1);
    await refreshStudent?.();
  };

  // Req 60, 63, 64: the panels show their own success message; this only re-reads the schedule and the banner status.
  const reloadAfterDraftChange = () => {
    setSuccess('');
    setAction({ loading: false, error: '', message: '' });
    setAttempt((value) => value + 1);
    refreshStudent?.();
  };

  const markReady = async () => {
    setReadyDialog({ ...CLOSED_DIALOG, open: true, loading: true });
    try {
      const response = await scheduleApi.markReadyForStudentReview(schedule.scheduleId);
      setReadyDialog(CLOSED_DIALOG);
      await reloadAfterAction(response.message);
    } catch (requestError) {
      setReadyDialog({ open: true, loading: false, error: describeFailure(requestError, 'The schedule could not be marked ready for student review.') });
    }
  };

  const processSelectedSchedule = async () => {
    setProcessDialog({ ...CLOSED_DIALOG, open: true, loading: true });
    try {
      const response = await scheduleApi.processSchedule(schedule.scheduleId);
      setProcessDialog(CLOSED_DIALOG);
      await reloadAfterAction(response.message);
    } catch (requestError) {
      setProcessDialog({ open: true, loading: false, error: describeFailure(requestError, 'The schedule could not be processed.') });
    }
  };

  const returnToDraft = async () => {
    setEditDialog({ ...CLOSED_DIALOG, open: true, loading: true });
    try {
      const response = await scheduleApi.returnScheduleToDraft(schedule.scheduleId);
      setScheduleId(schedule.scheduleId);
      setView('courses');
      setEditDialog(CLOSED_DIALOG);
      await reloadAfterAction(response.message);
    } catch (requestError) {
      setEditDialog({ open: true, loading: false, error: describeFailure(requestError, 'The schedule could not be returned to draft.') });
    }
  };

  const submitReopen = async () => {
    const reason = reopen.reason.trim();
    if (!reason) {
      setReopen((current) => ({ ...current, error: 'Enter a reason for reopening this schedule.' }));
      return;
    }
    setReopen((current) => ({ ...current, saving: true, error: '' }));
    try {
      const response = await scheduleApi.reopenSchedule(schedule.scheduleId, reason);
      setReopen(EMPTY_REOPEN);
      await reloadAfterAction(response.message);
    } catch (requestError) {
      setReopen((current) => ({ ...current, saving: false, error: describeFailure(requestError, 'The schedule could not be reopened.') }));
    }
  };

  const messages = [action.message, success].filter(Boolean);
  // Req 60, 63, 64: the course tools are there for the open draft, a schedule in student review, or before any schedule exists.
  const showCourses = canBuildAdvisingSchedule && !error && (schedule ? ['draft', 'ready_for_review'].includes(schedule.state) : !loading || attempt > 0);
  const views = [
    { value: 'timetable', label: 'Timetable' },
    ...(showCourses ? [{ value: 'courses', label: 'Courses and slots' }] : []),
    ...(canViewSchedulingPreferences ? [{ value: 'requests', label: 'Requests' }] : []),
  ];
  const view = views.some((option) => option.value === params.get('view')) ? params.get('view') : 'timetable';
  const setView = (value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value === 'timetable') next.delete('view'); else next.set('view', value);
    return next;
  }, { replace: true });
  // Users could not find where to edit: the toolbar offers it while the draft (new or reopened) can be changed.
  const canEditCourses = showCourses && canBuildAdvisingSchedule && canWork && schedule?.state === 'draft' && view !== 'courses';

  return (
    <section aria-label={`${student.fullName}'s schedule`} className="min-w-0 space-y-6">
      {/* One row: the view switch on the left; the group, the version and the action that moves the schedule on, on the right. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        {views.length > 1 ? <StatusFilter label="Schedule view" options={views} value={view} onChange={setView} /> : <span />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {/* Req 24: normal students' schedules come from a standard group. */}
          {schedule?.groupNumber != null && <span className="text-sm text-muted">Group {schedule.groupNumber}</span>}
          {!loading && schedules.length > 1 && (
            <div className="w-64 max-w-full">
              <SelectField
                appearance="filter"
                label="Schedule version"
                value={scheduleId || schedules.find((item) => item.state === 'draft')?._id || schedules[0]._id}
                onChange={(value) => {
                  setResult((previous) => ({ ...previous, loading: true, error: '' }));
                  setSuccess('');
                  setScheduleId(value);
                }}
                options={schedules.map((item, index) => ({
                  value: item._id,
                  label: `Version ${item.revision || schedules.length - index} · ${STATE_LABELS[item.state] || item.state.replace(/_/g, ' ')}${item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString('en-GB')}` : ''}`,
                }))}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {canEditCourses && (
              <Button variant="secondary" icon={Pencil} onClick={() => setView('courses')}>Edit courses and slots</Button>
            )}
            {canBuildAdvisingSchedule && canWork && !hasDraft && !schedule && (
              <Button icon={Plus} disabled={loading || action.loading || student.enrollmentStatus === 'inactive'} onClick={openDraft}>{action.loading ? 'Creating…' : 'Create draft'}</Button>
            )}
            {canBuildAdvisingSchedule && canWork && hasDraft && schedule?.state !== 'draft' && (
              <Button variant="secondary" icon={RotateCw} disabled={loading || action.loading} onClick={openDraft}>{action.loading ? 'Opening…' : 'Open draft'}</Button>
            )}
            {canMarkReady && <Button icon={Eye} onClick={() => { setSuccess(''); setReadyDialog({ ...CLOSED_DIALOG, open: true }); }}>Mark ready for student review</Button>}
            {canProcess && <Button variant="secondary" icon={Pencil} disabled={loading} onClick={() => { setSuccess(''); setEditDialog({ ...CLOSED_DIALOG, open: true }); }}>Edit courses and slots</Button>}
            {canProcess && <Button icon={CheckCircle2} onClick={() => { setSuccess(''); setProcessDialog({ ...CLOSED_DIALOG, open: true }); }}>Process schedule</Button>}
            {canReopen && <Button variant="secondary" icon={RotateCcw} onClick={() => { setSuccess(''); setReopen({ ...EMPTY_REOPEN, open: true }); }}>Reopen schedule</Button>}
          </div>
        </div>
      </div>
      {schedule?.kind === 'advising' && schedule.state === 'draft' && <ScheduleValidationPanel validation={schedule.validation} credit={schedule.credit} />}
      {action.error && <p role="alert" className="font-semibold text-maroon">{action.error}</p>}
      {messages.map((message) => <p key={message} role="status" className="font-semibold text-emerald-800">{message}</p>)}


      {view === 'timetable' && (loading ? (
        <p role="status" className="data-card flex items-center gap-2 py-10 text-muted sm:px-6"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading schedule…</p>
      ) : error ? (
        <p role="alert" className="data-card flex flex-wrap items-center gap-x-4 font-semibold text-maroon sm:px-6">
          {error}
          <button type="button" onClick={() => { setResult((previous) => ({ ...previous, loading: true, error: '' })); setAttempt((value) => value + 1); }} className={textLinkClass}>Try again</button>
        </p>
      ) : !schedule ? (
        <p role="status" className="data-card text-muted sm:p-6">No schedule for the active term yet.{showCourses ? ' Add courses in Courses and slots to start a draft.' : ''}</p>
      ) : (
        <div className="overflow-x-auto bg-white" role="region" aria-label={`${student.fullName}'s timetable`} tabIndex={0}><ScheduleGrid events={schedule.events || []} /></div>
      ))}

      {view === 'courses' && showCourses && (
        <div className="space-y-10">
          <AdvisingDraftTools
            key={student._id}
            student={student}
            termId={schedule?.term}
            scheduleId={schedule?.scheduleId}
            scheduleItems={schedule?.items || []}
            scheduleState={schedule?.state}
            onScheduleChanged={reloadAfterDraftChange}
          />
          {canViewSchedulingPreferences && <StudentSchedulingPreferences key={`preferences-${student._id}`} studentId={student._id} />}
        </div>
      )}

      {view === 'requests' && canViewSchedulingPreferences && (
        <div className="space-y-10">
          {/* Both bring their own heading and record sheets (not edited here). */}
          <StudentSchedulingPreferences key={student._id} studentId={student._id} />
          {canViewSlotChanges && <StudentPendingSlotChanges key={`slot-changes-${student._id}`} studentId={student._id} />}
        </div>
      )}
      <ConfirmDialog
        open={readyDialog.open}
        title="Mark this schedule ready for student review?"
        confirmLabel="Mark ready"
        confirmVariant="primary"
        icon={Eye}
        loading={readyDialog.loading}
        error={readyDialog.error}
        onCancel={() => setReadyDialog(CLOSED_DIALOG)}
        onConfirm={markReady}
      >
        {student.fullName} will get read-only access to this completed schedule and can submit pre-processing slot-change requests.
      </ConfirmDialog>
      <ConfirmDialog
        open={editDialog.open}
        title="Return this schedule to draft?"
        confirmLabel="Return to draft"
        confirmVariant="primary"
        icon={Pencil}
        loading={editDialog.loading}
        error={editDialog.error}
        onCancel={() => setEditDialog(CLOSED_DIALOG)}
        onConfirm={returnToDraft}
      >
        {student.fullName} will lose access to this schedule until you mark it ready for review again. You can edit its courses and slots in the draft.
      </ConfirmDialog>
      <ConfirmDialog
        open={processDialog.open}
        title="Process this advising schedule?"
        confirmLabel="Process schedule"
        confirmVariant="primary"
        icon={CheckCircle2}
        loading={processDialog.loading}
        error={processDialog.error}
        onCancel={() => setProcessDialog(CLOSED_DIALOG)}
        onConfirm={processSelectedSchedule}
      >
        This finalizes {student.fullName}&apos;s schedule. They will keep read-only access and can print or save it as a PDF, but can no longer submit a pre-processing slot-change request.
      </ConfirmDialog>
      <Dialog
        open={reopen.open}
        appearance="record"
        title="Reopen processed schedule"
        description={`Return ${student.fullName}'s schedule to Draft.`}
        size="md"
        busy={reopen.saving}
        onClose={() => setReopen(EMPTY_REOPEN)}
        onSubmit={submitReopen}
        footer={(
          <>
            <Button variant="secondary" disabled={reopen.saving} onClick={() => setReopen(EMPTY_REOPEN)}>Cancel</Button>
            <Button type="submit" loading={reopen.saving} loadingText="Reopening…" icon={RotateCcw}>Reopen schedule</Button>
          </>
        )}
      >
        <p className="text-ink">The student will no longer see this schedule until it is completed, validated, and marked ready for student review again.</p>
        {reopen.error && <p role="alert" className="font-semibold text-maroon">{reopen.error}</p>}
        <label htmlFor="reopen-reason" className="block">
          <span className="text-sm font-semibold text-ink">Reason</span>
          <textarea
            id="reopen-reason"
            value={reopen.reason}
            onChange={(event) => setReopen((current) => ({ ...current, reason: event.target.value, error: '' }))}
            maxLength={1000}
            rows={5}
            required
            disabled={reopen.saving}
            placeholder="Explain why this processed schedule needs further changes."
            className={`${controlClass()} mt-2 resize-y py-2.5 leading-6`}
          />
          <span className="mt-1 block text-right text-xs text-muted">{reopen.reason.length}/1000</span>
        </label>
      </Dialog>
    </section>
  );
}
