// Req 63: mandatory courses use the allowance first. The strip shows what the draft already uses and, dashed,
// what the ticked courses would add, so the Advisor sees the effect before saving. Numbers are always in text too.
import { creditBudget, hoursLabel } from '../../utils/advising';

function Key({ swatch, children }) {
  return <li className="flex items-center gap-2"><span aria-hidden="true" className={`h-2.5 w-4 shrink-0 rounded-sm ${swatch}`} />{children}</li>;
}

export default function CreditBudget({ credit, previewHours = 0 }) {
  const budget = creditBudget(credit, previewHours);
  if (!budget) return null;
  const { allowed, mandatory, other, preview, used, remaining, over, widths } = budget;
  const summary = over
    ? `${used} of ${allowed} hours: ${hoursLabel(over)} over the allowance`
    : `${used} of ${allowed} hours used, ${hoursLabel(remaining)} left`;

  return (
    <div>
      <p className={`text-sm font-medium tabular-nums ${over ? 'text-red-700' : 'text-gray-900'}`} aria-live="polite">{summary}</p>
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
