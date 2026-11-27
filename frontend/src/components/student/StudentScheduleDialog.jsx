// The student's timetable in a pop-up (Req 31), opened from a request page ("Student's schedule") so the reviewer
// stays on the request. Shows the draft when there is one (what the Advisor is building), otherwise the newest
// version, like the Schedule tab. The X in the corner (or Esc) closes it.
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Dialog from '../ui/Dialog';
import ScheduleGrid from '../ScheduleGrid';
import { scheduleApi } from '../../api/scheduleApi';
import errorMessage from '../../utils/errorMessage';

const STATE_LABELS = { draft: 'Draft', ready_for_review: 'Ready for student review', processed: 'Processed' };

export default function StudentScheduleDialog({ studentId, studentName, onClose }) {
  const [state, setState] = useState({ loading: true, schedule: null, version: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const { schedules = [] } = await scheduleApi.getStudentScheduleVersions(studentId, { signal: controller.signal });
        const shown = schedules.find((item) => item.state === 'draft') || schedules[0];
        const schedule = shown
          ? await scheduleApi.getMySchedule(studentId, { signal: controller.signal, params: { scheduleId: shown._id } })
          : null;
        if (!controller.signal.aborted) setState({ loading: false, schedule, version: shown, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setState({ loading: false, schedule: null, version: null, error: errorMessage(error, 'The schedule could not be loaded.') });
      }
    })();
    return () => controller.abort();
  }, [studentId]);

  const { loading, schedule, version, error } = state;
  const description = version
    ? [(version.revision ?? 1) > 1 && `Version ${version.revision}`, STATE_LABELS[version.state] || version.state?.replace(/_/g, ' ')].filter(Boolean).join(' · ')
    : undefined;

  return (
    <Dialog open size="2xl" appearance="record" className="!rounded-xl" title={`${studentName || 'Student'}'s schedule`} description={description} onClose={onClose}>
      {loading && <p role="status" className="flex items-center gap-2 py-6 text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading the schedule…</p>}
      {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      {!loading && !error && !schedule && <p className="text-muted">No schedule for the active term yet.</p>}
      {schedule && (
        <div className="overflow-hidden overflow-x-auto rounded-lg border border-rule" role="region" aria-label={`${studentName || 'Student'}'s timetable`} tabIndex={0}>
          <ScheduleGrid events={schedule.events || []} />
        </div>
      )}
    </Dialog>
  );
}
