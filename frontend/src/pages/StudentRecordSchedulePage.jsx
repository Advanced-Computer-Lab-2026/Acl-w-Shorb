import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Eye, Loader2, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import errorMessage, { errorDetails } from '../utils/errorMessage';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
import AdvisingDraftTools from '../components/advising/AdvisingDraftTools';
import DraftCoursesPanel from '../components/slots/DraftCoursesPanel';
import ScheduleValidationPanel from '../components/student/ScheduleValidationPanel';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Dialog from '../components/ui/Dialog';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import { canWorkInAdvising } from '../utils/advising';
import StudentPendingSlotChanges from '../components/student/StudentPendingSlotChanges';

const STATE_LABELS = {
  draft: 'Draft',
  ready_for_review: 'Ready for Student Review',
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
  const [processDialog, setProcessDialog] = useState(CLOSED_DIALOG);
  const [reopen, setReopen] = useState(EMPTY_REOPEN);
  const [success, setSuccess] = useState('');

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
  // An Advisor removed from the advising system can still view the schedule, but every change below is refused.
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

  return (
    <div className={`grid items-start gap-6 ${canViewSchedulingPreferences ? '2xl:grid-cols-[minmax(0,1fr)_22rem]' : ''}`}>
      <section aria-labelledby="student-schedule-title" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="student-schedule-title" className="text-xl font-semibold text-gray-900">Weekly schedule</h2>
            <p className="mt-1 text-sm text-gray-500">Schedule for {student.fullName}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
            {!loading && schedules.length > 1 && (
              <div className="w-full sm:w-auto">
                <label htmlFor="student-schedule-version" className="mb-1 block text-sm font-medium text-gray-700">Schedule version</label>
                <select
                  id="student-schedule-version"
                  value={scheduleId || schedules.find((item) => item.state === 'draft')?._id || schedules[0]._id}
                  onChange={(event) => {
                    setResult((previous) => ({ ...previous, loading: true, error: '' }));
                    setSuccess('');
                    setScheduleId(event.target.value);
                  }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {schedules.map((item, index) => (
                    <option key={item._id} value={item._id}>
                      Version {item.revision || schedules.length - index} · {STATE_LABELS[item.state] || item.state.replace(/_/g, ' ')}
                      {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {canBuildAdvisingSchedule && canWork && (
              <Button icon={hasDraft ? RotateCw : Plus} disabled={loading || action.loading} onClick={openDraft}>
                {action.loading ? 'Opening draft…' : hasDraft ? 'Continue draft' : 'Create draft'}
              </Button>
            )}
          </div>
        </div>
        <Alert variant="error">{action.error}</Alert>
        <Alert variant="success">{action.message}</Alert>
        <Alert variant="success" icon={CheckCircle2}>{success}</Alert>
        {loading ? (
          <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading schedule…</div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-white p-6">
            <p className="text-sm text-red-700">{error}</p>
            <button type="button" onClick={() => { setResult((previous) => ({ ...previous, loading: true, error: '' })); setAttempt((value) => value + 1); }} className="mt-4 rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">Try again</button>
          </div>
        ) : !schedule ? (
          <div role="status" className="rounded-xl border border-gray-200 bg-white px-6 py-14 text-center">
            <CalendarDays aria-hidden="true" className="mx-auto h-9 w-9 text-gray-400" />
            <h3 className="mt-4 font-semibold text-gray-900">No schedule available</h3>
            <p className="mt-2 text-sm text-gray-500">This student has no schedule recorded for their active term.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {schedule.kind === 'advising' && schedule.state === 'draft' && (
              <ScheduleValidationPanel validation={schedule.validation} credit={schedule.credit} />
            )}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="flex flex-col gap-3 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-gray-600">Status: <span className="font-semibold text-gray-900">{STATE_LABELS[schedule.state] || schedule.state.replace(/_/g, ' ')}</span>{schedule.groupNumber != null && <span className="ml-4">Group {schedule.groupNumber}</span>}</div>
                {canMarkReady && <Button icon={Eye} onClick={() => { setSuccess(''); setReadyDialog({ ...CLOSED_DIALOG, open: true }); }}>Mark ready for student review</Button>}
                {canProcess && <Button icon={CheckCircle2} onClick={() => { setSuccess(''); setProcessDialog({ ...CLOSED_DIALOG, open: true }); }}>Process schedule</Button>}
                {canReopen && <Button variant="secondary" icon={RotateCcw} onClick={() => { setSuccess(''); setReopen({ ...EMPTY_REOPEN, open: true }); }}>Reopen schedule</Button>}
              </div>
              {schedule.state === 'draft' && <p className="border-b border-gray-200 bg-indigo-50 px-5 py-3 text-sm text-indigo-900">This draft is saved automatically and will be available to continue later.</p>}
              <div className="overflow-x-auto p-4"><ScheduleGrid events={schedule.events || []} /></div>
            </div>
          </div>
        )}
        {/* Req 60, 63, 64: shown for the open draft, a schedule in student review, or before any schedule exists. */}
        {canBuildAdvisingSchedule && !error && (schedule ? ['draft', 'ready_for_review'].includes(schedule.state) : !loading || attempt > 0) && (
          <AdvisingDraftTools
            key={student._id}
            student={student}
            termId={schedule?.term}
            scheduleId={schedule?.scheduleId}
            scheduleItems={schedule?.items || []}
            scheduleState={schedule?.state}
            onScheduleChanged={reloadAfterDraftChange}
          />
        )}
        {canBuildAdvisingSchedule && canWork && schedule?.kind === 'advising' && schedule.state === 'draft' && (
          // Req 75-78. A slot change reloads the schedule in place, so the grid and validation update.
          <DraftCoursesPanel schedule={schedule} onChanged={reloadAfterDraftChange} />
        )}
      </section>
      {canViewSchedulingPreferences && <aside className="min-w-0 space-y-6" aria-label="Student schedule requests and preferences">
        <StudentSchedulingPreferences key={student._id} studentId={student._id} />
        {canViewSlotChanges && <StudentPendingSlotChanges key={`slot-changes-${student._id}`} studentId={student._id} />}
      </aside>}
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
        {student.fullName} will get read-only access to this completed schedule and can submit pre-processing slot-change requests. The server re-validates the schedule before changing its status.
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
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          The student will no longer see this schedule until it is completed, validated, and marked Ready for Student Review again.
        </div>
        <Alert>{reopen.error}</Alert>
        <label htmlFor="reopen-reason" className="block">
          <span className="text-sm font-semibold text-gray-800">Reason</span>
          <textarea
            id="reopen-reason"
            value={reopen.reason}
            onChange={(event) => setReopen((current) => ({ ...current, reason: event.target.value, error: '' }))}
            maxLength={1000}
            rows={5}
            required
            disabled={reopen.saving}
            placeholder="Explain why this processed schedule needs further changes."
            className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-100"
          />
          <span className="mt-1 block text-right text-xs text-gray-500">{reopen.reason.length}/1000</span>
        </label>
      </Dialog>
    </div>
  );
}
