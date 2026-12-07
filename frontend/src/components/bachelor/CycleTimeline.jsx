// B1: the cycle's four dates as a timeline (opens, proposals close, ranking closes, release), with what has
// passed ticked and the next date marked. An ordered list, so screen readers read it as steps.
import { Check } from 'lucide-react';
import { CYCLE_DATE_FIELDS } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';

export default function CycleTimeline({ cycle, now = new Date() }) {
  const released = Boolean(cycle.releasedAt);
  const steps = CYCLE_DATE_FIELDS.map((field) => {
    const at = new Date(cycle[field.name]);
    // The release step is done only once the release has run, not when its date passes.
    const done = field.name === 'releaseAt' ? released : at <= now;
    return { ...field, at, done };
  });
  const nextIndex = steps.findIndex((s) => !s.done);

  return (
    <ol className="grid gap-4 sm:grid-cols-4" aria-label="Cycle dates">
      {steps.map((step, index) => {
        const next = index === nextIndex;
        return (
          <li key={step.name} className={`border-t-2 pt-3 ${step.done ? 'border-indigo-600' : next ? 'border-[#9a6700]' : 'border-rule'}`}>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {step.done && <Check aria-hidden="true" className="h-4 w-4 text-indigo-600" />}
              {step.label}
              {step.done && <span className="sr-only">(passed)</span>}
              {next && <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-[#9a6700]">Next</span>}
            </p>
            <p className="mt-0.5 text-sm tabular-nums text-muted">{formatDeadline(step.at)}</p>
            {step.name === 'releaseAt' && !released && step.at <= now && (
              <p className="mt-0.5 text-sm text-[#9a6700]">Waiting for the release to run</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
