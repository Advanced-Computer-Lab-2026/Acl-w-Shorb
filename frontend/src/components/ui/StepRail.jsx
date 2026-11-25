// The setup steps, like the sections of an application: each shows what has been entered so far, and any step
// can be opened next. State is shown in words and a check, not by colour alone.
//   horizontal  a row of steps above the form (wide screens): a bar on top of each, navy when current or done
//   vertical    a list (narrow screens, inside the "Step 3 of 7" disclosure)
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from './oxford';
import ButtonWithBlockers from './ButtonWithBlockers';
import './StepRail.css';

const statusOf = (step) => (step.attention ? 'Needs fixing' : step.done ? 'Done' : 'Not done yet');

function Marker({ step, index }) {
  const done = step.done && !step.attention;
  return (
    <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center text-sm tabular-nums ${done ? 'text-indigo-600' : 'text-muted'}`}>
      {done ? <Check className="h-4 w-4" /> : index + 1}
    </span>
  );
}

function Summary({ step }) {
  if (!step.summary) return <span className="sr-only">{statusOf(step)}</span>;

  return (
    <span className={`mt-0.5 block truncate text-sm ${step.attention ? 'font-semibold text-maroon' : 'text-muted'}`} title={step.summary}>
      <span className="sr-only">{statusOf(step)}: </span>{step.summary}
    </span>
  );
}

function SlidingIndicator({ index, count, gap = 0 }) {
  if (index < 0) return null;
  return (
    <span
      aria-hidden="true"
      data-step-indicator=""
      className="step-rail-indicator bg-indigo-600"
      style={{
        width: `calc(${100 / count}% - ${gap * (count - 1) / count}rem)`,
        transform: `translateX(calc(${index * 100}% + ${index * gap}rem))`,
      }}
    />
  );
}

export default function StepRail({
  steps, current, onSelect, disabled = false, orientation = 'horizontal', slidingIndicator = false,
}) {
  if (orientation === 'vertical') {
    return (
      <nav aria-label="Setup steps">
        <ol className="border-t-2 border-indigo-600">
          {steps.map((step, index) => {
            const active = step.key === current;
            const locked = !active && (disabled || step.locked);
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
                  <span className="mt-0.5"><Marker step={step} index={index} /></span>
                  <span className="min-w-0">
                    <span className={`block text-[15px] ${active ? 'font-semibold' : ''} ${locked ? 'text-muted' : 'text-ink'}`}>{step.label}</span>
                    <Summary step={step} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }

  const index = steps.findIndex((step) => step.key === current);
  const gap = 0.5; // The rail uses gap-x-2, or 0.5rem between equal-width tracks.
  return (
    <nav className="relative" aria-label="Setup steps">
      <ol className="grid auto-cols-fr grid-flow-col gap-x-2">
        {steps.map((step, index) => {
          const active = step.key === current;
          const locked = !active && (disabled || step.locked);
          const bar = step.attention ? 'border-maroon' : active && !slidingIndicator ? 'border-indigo-600' : step.done && !slidingIndicator ? 'border-indigo-600/60' : 'border-rule';
          return (
            <li key={step.key} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelect(step.key)}
                disabled={locked}
                aria-current={active ? 'step' : undefined}
                className={`flex w-full flex-col items-start pb-2 pt-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed ${
                  slidingIndicator ? 'h-full border-b-2' : active ? 'border-t-4' : 'border-t-2 pt-[calc(0.75rem+2px)] hover:border-indigo-600/60 disabled:hover:border-rule'
                } ${bar}`}
              >
                <span className="flex min-w-0 max-w-full items-start gap-2">
                  <Marker step={step} index={index} />
                  <span className={`text-[15px] leading-5 ${active ? 'font-semibold text-ink' : locked ? 'text-muted' : 'text-ink'}`}>{step.label}</span>
                </span>
                <span className="block max-w-full pl-7"><Summary step={step} /></span>
              </button>
            </li>
          );
        })}
      </ol>
      {slidingIndicator && <SlidingIndicator index={index} count={steps.length} gap={gap} />}
    </nav>
  );
}

export function StepNavigation({ steps, current, onSelect, disabled, slidingIndicator }) {
  const index = steps.findIndex((step) => step.key === current);
  const rail = { steps, current, onSelect, disabled };

  return (
    <>
      <details className="border-y border-rule lg:hidden">
        <summary className="relative flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
          Step {index + 1} of {steps.length} · {steps[index]?.label}
          <span className="ml-auto shrink-0 font-normal text-indigo-600 underline underline-offset-4">All steps</span>
          {slidingIndicator && <SlidingIndicator index={index} count={steps.length} />}
        </summary>
        <div className="pb-4"><StepRail {...rail} orientation="vertical" /></div>
      </details>
      <div className="hidden lg:block"><StepRail {...rail} slidingIndicator={slidingIndicator} /></div>
    </>
  );
}

// The end of every step, the same everywhere: the previous step on the left; stopping and the main action
// on the right. The draft keeps whatever was saved.
export function StepFooter({
  onBack, backLabel, onExit, exitLabel = 'Save and exit', onContinue, continueLabel = 'Save and continue',
  continueDisabled = false, continueBlockers, continueBlockedAction, busy, busyLabel = 'Saving…', primary = true, arrow = true, note,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-rule pt-6">
      <div className="min-h-11">
        {onBack && (
          <button type="button" onClick={onBack} disabled={busy} className={textLinkClass}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />{backLabel}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-3">
        {note && <p className="text-sm text-muted">{note}</p>}
        {onExit && <button type="button" onClick={onExit} disabled={busy} className={textLinkClass}>{exitLabel}</button>}
        {onContinue && (
          <ButtonWithBlockers blockers={continueBlockers} blockedAction={continueBlockedAction} onClick={onContinue} disabled={busy || continueDisabled} className={primary ? primaryButtonClass : secondaryButtonClass}>
            {busy ? busyLabel : continueLabel}
            {!busy && arrow && <ArrowRight aria-hidden="true" className="h-4 w-4" />}
          </ButtonWithBlockers>
        )}
      </div>
    </div>
  );
}

// Heading and one line of guidance at the top of a step.
export function StepHeading({ id = 'step-heading', title, children, ref }) {
  return (
    <div className="space-y-1">
      <h2 id={id} ref={ref} tabIndex={-1} className="font-serif text-2xl font-semibold leading-tight text-ink focus:outline-none">{title}</h2>
      {children && <p className="max-w-prose text-muted">{children}</p>}
    </div>
  );
}
