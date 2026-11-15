import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const ISSUE_LABELS = {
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

export default function ScheduleValidationPanel({ validation, credit }) {
  if (!validation) return null;
  const issues = validation.issues || [];
  const allowedHours = credit?.standardAllowance == null
    ? null
    : Number(credit.standardAllowance) + Number(credit.approvedExtraHours || 0);

  if (!issues.length) {
    return (
      <section aria-labelledby="schedule-validation-title" className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900">
        <div className="flex items-start gap-3">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h3 id="schedule-validation-title" className="font-semibold">Ready for processing</h3>
            <p className="mt-1 text-sm text-emerald-800">All schedule rules pass. Checked {formatCheckedAt(validation.checkedAt)}.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="schedule-validation-title" className="overflow-hidden rounded-xl border border-amber-300 bg-white">
      <div className="flex flex-col gap-3 bg-amber-50 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h3 id="schedule-validation-title" className="font-semibold text-amber-950">Fix {issues.length} validation {issues.length === 1 ? 'issue' : 'issues'} before processing</h3>
            <p className="mt-1 text-sm text-amber-900">Every blocking issue is listed below. Checked {formatCheckedAt(validation.checkedAt)}.</p>
          </div>
        </div>
        <p className="shrink-0 text-sm tabular-nums text-amber-900">
          {credit?.selectedHours ?? 0} selected / {allowedHours ?? 'not set'} allowed hours
        </p>
      </div>
      <ol className="divide-y divide-gray-100" aria-label="Schedule validation issues">
        {issues.map((entry, index) => (
          <li key={`${entry.code}-${index}`} className="grid gap-1 px-5 py-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-5">
            <p className="text-sm font-semibold text-gray-900">{ISSUE_LABELS[entry.code] || 'Schedule issue'}</p>
            <p className="text-sm leading-6 text-gray-700">{entry.message}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

