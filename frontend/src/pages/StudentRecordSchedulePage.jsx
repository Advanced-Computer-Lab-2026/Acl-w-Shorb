import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Eye, Loader2, Plus, RotateCw } from 'lucide-react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import errorMessage from '../utils/errorMessage';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
import EligibleCoursesPanel from '../components/student/EligibleCoursesPanel';
import ScheduleValidationPanel from '../components/student/ScheduleValidationPanel';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';

const STATE_LABELS = {
  draft: 'Draft',
  ready_for_review: 'Ready for Student Review',
  processed: 'Processed',
};

export default function StudentRecordSchedulePage() {
  const { user } = useAuth();
  const { student, canViewSchedulingPreferences, canBuildAdvisingSchedule, refreshStudent } = useOutletContext();
  const [scheduleId, setScheduleId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, schedules: [], schedule: null, error: '' });
  const [action, setAction] = useState({ loading: false, error: '', message: '' });
  const [readyDialog, setReadyDialog] = useState({ open: false, loading: false, error: '' });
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
      const result = await scheduleApi.createOrResumeAdvisingDraft(student._id);
      setScheduleId(result.schedule._id);
      setAction({
        loading: false,
        error: '',
        message: result.created ? 'Draft created and saved.' : 'Resuming the saved draft.',
      });
    } catch (error) {
      setAction({ loading: false, error: errorMessage(error, 'The draft schedule could not be opened.'), message: '' });
    }
  };

  const { loading, schedules, schedule, error } = result;
  const hasDraft = schedules.some((item) => item.state === 'draft');
  const canMarkReady = student.studentType === 'advising'
    && schedule?.kind === 'advising'
    && schedule?.state === 'draft'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);

  const markReady = async () => {
    setReadyDialog((value) => ({ ...value, loading: true, error: '' }));
    try {
      const response = await scheduleApi.markReadyForStudentReview(schedule.scheduleId);
      setResult((value) => ({
        ...value,
        schedule: { ...value.schedule, ...response.schedule },
        schedules: value.schedules.map((item) => String(item._id) === String(response.schedule.scheduleId)
          ? { ...item, state: response.schedule.state, readyForReviewAt: response.schedule.readyForReviewAt }
          : item),
      }));
      setReadyDialog({ open: false, loading: false, error: '' });
      setSuccess(response.message);
      await refreshStudent?.();
    } catch (requestError) {
      setReadyDialog({ open: true, loading: false, error: errorMessage(requestError, 'The schedule could not be marked ready for student review.') });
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
              <select id="student-schedule-version" value={scheduleId || schedules.find((item) => item.state === 'draft')?._id || schedules[0]._id} onChange={(event) => {
                setResult((previous) => ({ ...previous, loading: true, error: '' }));
                setScheduleId(event.target.value);
              }} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {schedules.map((item, index) => <option key={item._id} value={item._id}>Version {schedules.length - index} · {item.state.replace(/_/g, ' ')}{item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}</option>)}
              </select>
            </div>
          )}
          {canBuildAdvisingSchedule && (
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
              {canMarkReady && <Button icon={Eye} onClick={() => { setSuccess(''); setReadyDialog({ open: true, loading: false, error: '' }); }}>Mark ready for student review</Button>}
            </div>
            {schedule.state === 'draft' && <p className="border-b border-gray-200 bg-indigo-50 px-5 py-3 text-sm text-indigo-900">This draft is saved automatically and will be available to continue later.</p>}
            <div className="overflow-x-auto p-4"><ScheduleGrid events={schedule.events || []} /></div>
          </div>
        </div>
      )}
      {canBuildAdvisingSchedule && schedule?.state === 'draft' && (
        <EligibleCoursesPanel studentId={student._id} scheduleId={schedule.scheduleId} />
      )}
    </section>
    {canViewSchedulingPreferences && <StudentSchedulingPreferences key={student._id} studentId={student._id} />}
    <ConfirmDialog
      open={readyDialog.open}
      title="Mark this schedule ready for student review?"
      confirmLabel="Mark ready"
      confirmVariant="primary"
      icon={Eye}
      loading={readyDialog.loading}
      error={readyDialog.error}
      onCancel={() => setReadyDialog({ open: false, loading: false, error: '' })}
      onConfirm={markReady}
    >
      {student.fullName} will get read-only access to this completed schedule and can submit pre-processing slot-change requests. The server will verify the latest schedule validation before changing its status.
    </ConfirmDialog>
    </div>
  );
}
