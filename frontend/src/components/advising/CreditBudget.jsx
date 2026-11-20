// Reqs 63, 73: show the live credit totals and the effect of mandatory courses ticked for addition.
import { creditBudget, hoursLabel } from '../../utils/advising';

function Key({ swatch, children }) {
  return <li className="flex items-center gap-2"><span aria-hidden="true" className={`h-2.5 w-4 shrink-0 rounded-sm ${swatch}`} />{children}</li>;
}

export default function CreditBudget({ credit, previewHours = 0 }) {
  const budget = creditBudget(credit, previewHours);
  if (!budget) return null;
  const {
    allowed, baseAllowance, approvedExtra, mandatory, other, preview, used, extraNeeded, uncovered, remaining, over, widths,
  } = budget;
  const summary = over
    ? `${used} of ${allowed} hours: ${hoursLabel(over)} over the allowance`
    : `${used} of ${allowed} hours used, ${hoursLabel(remaining)} left`;

  return (
    <div>
      <p className={`text-sm font-medium tabular-nums ${over ? 'text-red-700' : 'text-gray-900'}`} aria-live="polite">{summary}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-gray-100 py-3 sm:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-gray-600">Selected</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-gray-900">{used} h</dd>
          {preview > 0 && <dd className="mt-0.5 text-xs text-gray-500">Includes {preview} h ticked to add</dd>}
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-gray-600">Allowed</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-gray-900">{allowed} h</dd>
          <dd className="mt-0.5 text-xs text-gray-500">
            {baseAllowance} h base{approvedExtra > 0 ? ` + ${approvedExtra} h approved extra` : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-gray-600">Extra hours</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-gray-900">{extraNeeded} h</dd>
          <dd className="mt-0.5 text-xs text-gray-500">
            {uncovered > 0 ? `${uncovered} h still need approval` : extraNeeded > 0 ? 'Covered by approval' : 'None needed'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-gray-600">Remaining</dt>
          <dd className={`mt-1 text-sm font-semibold tabular-nums ${remaining < 0 ? 'text-red-700' : 'text-gray-900'}`}>
            {remaining < 0 ? `−${Math.abs(remaining)} h` : `${remaining} h`}
          </dd>
        </div>
      </dl>
      <div aria-hidden="true" className="relative mt-2 flex h-3 overflow-hidden rounded-full bg-gray-100">
        <span className="h-full bg-indigo-800 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${widths.mandatory}%` }} />
        <span className="h-full bg-indigo-300 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${widths.other}%` }} />
        {preview > 0 && <span className={`h-full rounded-r-full border-2 border-dashed ${over ? 'border-red-500 bg-red-50' : 'border-indigo-500 bg-indigo-50'}`} style={{ width: `${widths.preview}%` }} />}
        {over > 0 && <span className="absolute inset-y-0 w-0.5 bg-gray-900" style={{ left: `${widths.allowedMark}%` }} />}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
        <Key swatch="bg-indigo-800">Mandatory in draft: {mandatory} h</Key>
        <Key swatch="bg-indigo-300">{credit.hasBachelorProject ? 'Bachelor project and other courses' : 'Other courses'}: {other} h</Key>
        {preview > 0 && <Key swatch={`border-2 border-dashed ${over ? 'border-red-500' : 'border-indigo-500'}`}>Ticked to add: {preview} h</Key>}
        {over > 0 && <Key swatch="bg-gray-900">Allowance limit: {allowed} h</Key>}
      </ul>
    </div>
  );
}
