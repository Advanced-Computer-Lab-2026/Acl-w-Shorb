// The list of setup steps beside the form, like the sections of an application: each shows what has been
// entered so far, and any step can be opened next. State is shown in words and a check, not by colour alone.
import { Check } from 'lucide-react';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../ui/oxford';

export default function StepRail({
  steps, current, onSelect, disabled = false,
}) {
  return (
    <nav aria-label="Setup steps" className="lg:sticky lg:top-24 lg:self-start">
      <ol className="border-t-2 border-indigo-600">
        {steps.map((step, index) => {
          const active = step.key === current;
          const locked = disabled && step.key !== current;
          const status = step.attention ? 'Needs fixing' : step.done ? 'Done' : 'Not done yet';
          return (
            <li key={step.key} className="border-b border-rule">
              <button
                type="button"
                onClick={() => onSelect(step.key)}
                disabled={locked}
                aria-current={active ? 'step' : undefined}
                className={`-ml-px flex w-full items-start gap-3 border-l-2 py-3 pl-3 pr-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed ${
                  active ? 'border-indigo-600 bg-white' : 'border-transparent hover:bg-white disabled:hover:bg-transparent'
                }`}
              >
                <span aria-hidden="true" className={`mt-0.5 grid size-5 shrink-0 place-items-center text-sm tabular-nums ${step.done && !step.attention ? 'text-indigo-600' : 'text-muted'}`}>
                  {step.done && !step.attention ? <Check className="h-4 w-4" /> : index + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[15px] ${active ? 'font-semibold text-ink' : locked ? 'text-muted' : 'text-ink'}`}>{step.label}</span>
                  <span className={`mt-0.5 block truncate text-sm ${step.attention ? 'font-semibold text-maroon' : 'text-muted'}`} title={step.summary}>
                    <span className="sr-only">{status}: </span>{step.summary}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// The end of every step: carry on to the next one, or stop here; the draft keeps what was saved.
export function StepFooter({
  onContinue, continueLabel = 'Save and continue', onExit, exitLabel = 'Save and exit', busy, primary = true,
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-rule pt-6">
      {onContinue && (
        <button type="button" onClick={onContinue} disabled={busy} className={primary ? primaryButtonClass : secondaryButtonClass}>
          {busy ? 'Saving…' : continueLabel}
        </button>
      )}
      {onExit && <button type="button" onClick={onExit} disabled={busy} className={textLinkClass}>{exitLabel}</button>}
    </div>
  );
}

// Heading and one line of guidance at the top of a step.
export function StepHeading({ id = 'step-heading', title, children }) {
  return (
    <div className="space-y-1">
      <h2 id={id} tabIndex={-1} className="font-serif text-2xl font-semibold leading-tight text-ink focus:outline-none">{title}</h2>
      {children && <p className="max-w-prose text-muted">{children}</p>}
    </div>
  );
}
