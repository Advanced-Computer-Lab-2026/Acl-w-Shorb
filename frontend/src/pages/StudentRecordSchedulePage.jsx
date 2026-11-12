import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, Loader2, RotateCcw } from 'lucide-react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import errorMessage from '../utils/errorMessage';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
import Dialog from '../components/ui/Dialog';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';

const EMPTY_REOPEN = { open: false, reason: '', error: '', saving: false };

export default function StudentRecordSchedulePage() {
  const { student, canViewSchedulingPreferences } = useOutletContext();
  const { user } = useAuth();
  const [scheduleId, setScheduleId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, schedules: [], schedule: null, error: '' });
  const [reopen, setReopen] = useState(EMPTY_REOPEN);
  const [notice, setNotice] = useState('');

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
  const canReopen = student.studentType === 'advising'
    && schedule?.kind === 'advising'
    && schedule?.state === 'processed'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);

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
      setNotice(response.message);
      setAttempt((value) => value + 1);
    } catch (requestError) {
      setReopen((current) => ({
        ...current,
        saving: false,
        error: errorMessage(requestError, 'The schedule could not be reopened.'),
      }));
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
          {!loading && (
            <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-end">
              {schedules.length > 1 && (
                <div className="w-full sm:w-auto">
                  <label htmlFor="student-schedule-version" className="mb-1 block text-sm font-medium text-gray-700">Schedule version</label>
                  <select
                    id="student-schedule-version"
                    value={scheduleId || schedules[0]._id}
                    onChange={(event) => {
                      setResult((previous) => ({ ...previous, loading: true, error: '' }));
                      setNotice('');
                      setScheduleId(event.target.value);
                    }}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {schedules.map((item, index) => (
                      <option key={item._id} value={item._id}>
                        Version {item.revision || schedules.length - index} · {item.state.replace(/_/g, ' ')}
                        {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString()}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {canReopen && (
                <Button variant="secondary" icon={RotateCcw} onClick={() => { setNotice(''); setReopen({ ...EMPTY_REOPEN, open: true }); }}>
                  Reopen schedule
                </Button>
              )}
            </div>
          )}
        </div>

        <Alert variant="success">{notice}</Alert>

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
            <div className="border-b border-gray-200 px-5 py-4 text-sm text-gray-600">
              Status: <span className="font-semibold capitalize text-gray-900">{schedule.state.replace(/_/g, ' ')}</span>
              {schedule.groupNumber != null && <span className="ml-4">Group {schedule.groupNumber}</span>}
            </div>
            <div className="overflow-x-auto p-4"><ScheduleGrid events={schedule.events || []} /></div>
          </div>
        )}
      </section>

      {canViewSchedulingPreferences && <StudentSchedulingPreferences key={student._id} studentId={student._id} />}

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
