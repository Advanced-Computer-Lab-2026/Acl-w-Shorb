// Req 80-82: the server's validation of an advising draft, as a white sheet above the schedule (like the admin
// record sheets): one quiet line when every rule passes, otherwise the blocking issues under a navy-ruled list.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import '../ui/DataCard.css';

const ISSUE_LABELS = {
  empty_schedule: 'No courses',
  missing_mandatory_course: 'Missing mandatory course',
  missing_required_slot: 'Missing required slot',
  prerequisite_not_met: 'Prerequisite not met',
  unpublished_offering: 'Unpublished offering',
  timetable_clash: 'Timetable clash',
  capacity_exceeded: 'No slot capacity',
  credit_hours_exceeded: 'Credit-hour limit',
};

const formatCheckedAt = (value) => value
  ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  : 'just now';

// inline: the passing line without its white band, to sit in a toolbar row (the Schedule tab); the list of
// issues is always its own sheet.
export default function ScheduleValidationPanel({ validation, credit, inline = false }) {
  if (!validation) return null;
  const issues = validation.issues || [];
  const allowedHours = credit?.standardAllowance == null
    ? null
    : Number(credit.standardAllowance) + Number(credit.approvedExtraHours || 0);

  // One quiet line when every rule passes; a ruled list of the blocking issues otherwise.
  if (!issues.length) {
    return (
      <section aria-labelledby="schedule-validation-title" className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-ink ${inline ? '' : 'data-card sm:px-6'}`}>
        <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-700" />
        <h3 id="schedule-validation-title" className="font-semibold">Ready for processing</h3>
        <span className="text-muted">· all schedule rules pass</span>
      </section>
    );
  }

  return (
    <section aria-labelledby="schedule-validation-title" className="data-card space-y-3 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 id="schedule-validation-title" className="flex items-center gap-2 font-semibold text-maroon">
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          Fix {issues.length} {issues.length === 1 ? 'issue' : 'issues'} before processing
        </h3>
        <p className="text-sm tabular-nums text-muted">
          {credit?.selectedHours ?? 0} of {allowedHours ?? '—'} hours · checked {formatCheckedAt(validation.checkedAt)}
        </p>
      </div>
      <ol className="divide-y divide-rule border-b border-t-2 border-b-rule border-t-indigo-600" aria-label="Schedule validation issues">
        {issues.map((entry, index) => (
          <li key={`${entry.code}-${index}`} className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-5">
            <p className="font-semibold text-ink">{ISSUE_LABELS[entry.code] || 'Schedule issue'}</p>
            <p className="text-ink">{entry.message}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
