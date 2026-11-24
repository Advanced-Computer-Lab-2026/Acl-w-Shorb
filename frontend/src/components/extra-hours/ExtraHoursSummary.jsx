import { useState } from 'react';
import { money, statusLabel } from '../../constants/extraHours';

// quietHeadings: the page already names this part (e.g. a record-sheet row), so the headings are for screen readers only.
export default function ExtraHoursSummary({ request, compact = false, courseHeading = 'Requested courses', quietHeadings = false }) {
  const headingClass = quietHeadings ? 'sr-only' : 'font-serif text-xl font-semibold text-ink';
  const [pricingExpanded, setPricingExpanded] = useState(false);
  const showPricing = !compact || pricingExpanded;
  const showCategory = showPricing && (!compact || request.courses.some((course) => typeof course.isRepeated === 'boolean'));
  const checks = request.eligibility?.checks ?? [];
  const passed = checks.filter((check) => check.passed);
  const visibleChecks = compact ? checks.filter((check) => !check.passed) : checks;
  return <div className="space-y-6">
    <section aria-labelledby="requested-courses" className="space-y-3">
      <div className={`flex flex-wrap items-center gap-2 ${quietHeadings ? 'justify-end' : 'justify-between'}`}>
        <h2 id="requested-courses" className={headingClass}>{compact ? courseHeading : 'Requested courses and cost'}</h2>
        {compact && <button type="button" className="rounded text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-indigo-600" aria-expanded={pricingExpanded} aria-controls="course-cost-table" onClick={() => setPricingExpanded(!pricingExpanded)}>{pricingExpanded ? 'Hide pricing details' : 'Show pricing details'}</button>}
      </div>
      <div className="overflow-x-auto border-b border-rule"><table id="course-cost-table" className="w-full border-t-2 border-indigo-600 text-left text-[15px]">
        <caption className="sr-only">Itemized extra-hours request in {request.currency || 'EGP'}</caption>
        <thead className="border-b border-[#75818a] text-sm font-semibold text-indigo-600"><tr>{['Course', ...(showCategory ? ['Pricing'] : []), 'Hours', ...(showPricing ? ['Per hour'] : []), 'Subtotal'].map((label) => <th key={label} scope="col" className={`px-4 py-3 ${['Course', 'Pricing'].includes(label) ? '' : 'text-right'}`}>{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-rule">{request.courses.map((course) => <tr key={course.course ?? course.id}>
          <th scope="row" className="px-4 py-3 font-medium text-gray-900"><span className="block whitespace-nowrap">{course.courseCode}</span><span className="block min-w-40 font-normal text-gray-600">{course.courseName}</span></th>
          {showCategory && <td className="px-4 py-3">{typeof course.isRepeated !== 'boolean' ? 'Not recorded' : course.isRepeated ? 'Repeated course' : 'New course'}</td>}
          <td className="px-4 py-3 text-right tabular-nums">{course.creditHours}</td>
          {showPricing && <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.pricePerHour, request.currency)}</td>}
          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.subtotal, request.currency)}</td>
        </tr>)}</tbody>
        {!compact && <tfoot className="border-t border-[#75818a] font-semibold"><tr><th scope="row" colSpan={2} className="px-4 py-3">Total</th><td className="px-4 py-3 text-right tabular-nums">{request.requestedHours}</td><td /><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(request.totalCost, request.currency)}</td></tr></tfoot>}
      </table></div>
    </section>
    {request.eligibility && <section aria-labelledby="eligibility-checks" className="space-y-3">
      <h2 id="eligibility-checks" className={headingClass}>Eligibility checks</h2>
      {request.eligibility.bachelorSemester
        ? <p className="text-sm text-gray-600">Bachelor semester: the project takes the {request.eligibility.standardAllowance}-hour standard allowance, so every course taken with it is extra hours. The 34-hour and three-hour limits do not apply; at most two core and two humanities courses can be taken with the project.</p>
        : <p className="text-sm text-gray-600">{!compact && <>Standard allowance: {request.eligibility.standardAllowance} hours. </>}Resulting total, including other active requests: <strong>{request.eligibility.resultingTotalHours} of {request.eligibility.maxTotalHours} hours</strong>.</p>}
      {visibleChecks.length > 0 && <ul className="space-y-2 text-sm">{visibleChecks.map((check) => <li key={check.rule} className={check.passed ? 'text-gray-700' : 'text-red-700'}><span className="font-semibold">{check.passed ? 'Passed' : 'Blocked'}: </span>{check.message || statusLabel(check.rule)}</li>)}</ul>}
      {compact && <details className="text-sm text-gray-700">
        <summary className="w-fit cursor-pointer rounded py-1 font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-600">Eligibility details</summary>
        <p className="mt-2">Standard allowance: {request.eligibility.standardAllowance} hours.</p>
        {passed.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{passed.map((check) => <li key={check.rule}><strong>Passed: </strong>{check.message || statusLabel(check.rule)}</li>)}</ul>}
      </details>}
    </section>}
  </div>;
}
