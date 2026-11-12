import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Loader2 } from 'lucide-react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import errorMessage, { errorDetails } from '../utils/errorMessage';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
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
  const { student, canViewSchedulingPreferences, refreshStudent } = useOutletContext();
  const [scheduleId, setScheduleId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, schedules: [], schedule: null, error: '' });
  const [processDialog, setProcessDialog] = useState({ open: false, loading: false, error: '' });
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const { schedules = [] } = await scheduleApi.getStudentScheduleVersions(student._id, { signal: controller.signal });
        const selectedId = scheduleId || schedules[0]?._id;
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

  const { loading, schedules, schedule, error } = result;
  const canProcess = student.studentType === 'advising'
    && schedule?.kind === 'advising'
    && schedule?.state === 'ready_for_review'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);

  const processSelectedSchedule = async () => {
    setProcessDialog((value) => ({ ...value, loading: true, error: '' }));
    try {
      const response = await scheduleApi.processSchedule(schedule.scheduleId);
      setResult((value) => ({
        ...value,
        schedule: { ...value.schedule, ...response.schedule },
        schedules: value.schedules.map((item) => String(item._id) === String(response.schedule.scheduleId)
          ? { ...item, state: response.schedule.state, processedAt: response.schedule.processedAt }
          : item),
      }));
      setProcessDialog({ open: false, loading: false, error: '' });
      setSuccess(response.message);
      await refreshStudent?.();
    } catch (requestError) {
      const message = errorMessage(requestError, 'The schedule could not be processed.');
      const details = errorDetails(requestError);
      setProcessDialog({ open: true, loading: false, error: details.length ? `${message} ${details.join(' ')}` : message });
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
        {!loading && schedules.length > 1 && (
          <div className="w-full sm:w-auto">
            <label htmlFor="student-schedule-version" className="mb-1 block text-sm font-medium text-gray-700">Schedule version</label>
            <select id="student-schedule-version" value={scheduleId || schedules[0]._id} onChange={(event) => {
              setResult((previous) => ({ ...previous, loading: true, error: '' }));
              setScheduleId(event.target.value);
            }} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {schedules.map((item, index) => <option key={item._id} value={item._id}>Version {schedules.length - index} · {item.state.replace(/_/g, ' ')}{item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}</option>)}
            </select>
          </div>
        )}
      </div>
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
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-gray-600">Status: <span className="font-semibold text-gray-900">{STATE_LABELS[schedule.state] || schedule.state.replace(/_/g, ' ')}</span>{schedule.groupNumber != null && <span className="ml-4">Group {schedule.groupNumber}</span>}</div>
            {canProcess && <Button icon={CheckCircle2} onClick={() => { setSuccess(''); setProcessDialog({ open: true, loading: false, error: '' }); }}>Process schedule</Button>}
          </div>
          <div className="overflow-x-auto p-4"><ScheduleGrid events={schedule.events || []} /></div>
        </div>
      )}
    </section>
    {canViewSchedulingPreferences && <StudentSchedulingPreferences key={student._id} studentId={student._id} />}
    <ConfirmDialog
      open={processDialog.open}
      title="Process this advising schedule?"
      confirmLabel="Process schedule"
      confirmVariant="primary"
      icon={CheckCircle2}
      loading={processDialog.loading}
      error={processDialog.error}
      onCancel={() => setProcessDialog({ open: false, loading: false, error: '' })}
      onConfirm={processSelectedSchedule}
    >
      This finalizes {student.fullName}&apos;s schedule. They will keep read-only access and can print or save it as a PDF, but can no longer submit a pre-processing slot-change request.
    </ConfirmDialog>
    </div>
  );
}
