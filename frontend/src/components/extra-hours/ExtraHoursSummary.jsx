import { useState } from 'react';
import { money, statusLabel } from '../../constants/extraHours';
import { RecordRow, RecordSheet } from '../requests/RequestReview';

// quietHeadings: the page already names this part (e.g. a record-sheet row), so the headings are for screen readers only.
// asSheet: show the two parts as ruled rows of a record sheet (the quote on the new-request page).
export default function ExtraHoursSummary({ request, compact = false, courseHeading = 'Requested courses', quietHeadings = false, asSheet = false }) {
  const headingClass = quietHeadings || asSheet ? 'sr-only' : 'font-serif text-xl font-semibold text-ink';
  const [pricingExpanded, setPricingExpanded] = useState(false);
  const showPricing = !compact || pricingExpanded;
  const showCategory = showPricing && (!compact || request.courses.some((course) => typeof course.isRepeated === 'boolean'));
  const checks = request.eligibility?.checks ?? [];
  const passed = checks.filter((check) => check.passed);
  const visibleChecks = compact ? checks.filter((check) => !check.passed) : checks;
  const courses = <section aria-labelledby="requested-courses" className="space-y-3">
      <div className={`flex flex-wrap items-center gap-2 ${quietHeadings || asSheet ? 'justify-end' : 'justify-between'}`}>
        <h2 id="requested-courses" className={headingClass}>{compact ? courseHeading : 'Requested courses and cost'}</h2>
        {compact && <button type="button" className="min-h-11 text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" aria-expanded={pricingExpanded} aria-controls="course-cost-table" onClick={() => setPricingExpanded(!pricingExpanded)}>{pricingExpanded ? 'Hide pricing details' : 'Show pricing details'}</button>}
      </div>
      <div className="overflow-x-auto border-b border-rule"><table id="course-cost-table" className="w-full text-left text-[15px]">
        <caption className="sr-only">Itemized extra-hours request in {request.currency || 'EGP'}</caption>
        <thead className="border-b-2 border-indigo-600 bg-[#f3f4f9] text-base font-semibold text-indigo-600"><tr>{['Course', ...(showCategory ? ['Pricing'] : []), 'Hours', ...(showPricing ? ['Per hour'] : []), 'Subtotal'].map((label) => <th key={label} scope="col" className={`px-4 py-3 ${['Course', 'Pricing'].includes(label) ? '' : 'text-right'}`}>{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-rule">{request.courses.map((course) => <tr key={course.course ?? course.id}>
          <th scope="row" className="px-4 py-3 font-medium text-ink"><span className="block whitespace-nowrap">{course.courseCode}</span><span className="block min-w-40 font-normal text-muted">{course.courseName}</span></th>
          {showCategory && <td className="px-4 py-3">{typeof course.isRepeated !== 'boolean' ? 'Not recorded' : course.isRepeated ? 'Repeated course' : 'New course'}</td>}
          <td className="px-4 py-3 text-right tabular-nums">{course.creditHours}</td>
          {showPricing && <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.pricePerHour, request.currency)}</td>}
          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.subtotal, request.currency)}</td>
        </tr>)}</tbody>
        {!compact && <tfoot className="border-t-2 border-indigo-600 bg-[#f3f4f9] font-semibold"><tr><th scope="row" colSpan={2} className="px-4 py-3">Total</th><td className="px-4 py-3 text-right tabular-nums">{request.requestedHours}</td><td /><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(request.totalCost, request.currency)}</td></tr></tfoot>}
      </table></div>
    </section>;
  const eligibility = request.eligibility && <section aria-labelledby="eligibility-checks" className="space-y-3">
      <h2 id="eligibility-checks" className={headingClass}>Eligibility checks</h2>
      {request.eligibility.bachelorSemester
        ? <p className="text-sm text-muted">Bachelor semester: the project takes the {request.eligibility.standardAllowance}-hour standard allowance, so every course taken with it is extra hours. The 34-hour and three-hour limits do not apply; at most two core and two humanities courses can be taken with the project.</p>
        : <p className="text-sm text-muted">{!compact && <>Standard allowance: {request.eligibility.standardAllowance} hours. </>}Resulting total, including other active requests: <strong>{request.eligibility.resultingTotalHours} of {request.eligibility.maxTotalHours} hours</strong>.</p>}
      {visibleChecks.length > 0 && <ul className="space-y-2 text-sm">{visibleChecks.map((check) => <li key={check.rule} className={check.passed ? 'text-ink' : 'text-maroon'}><span className="font-semibold">{check.passed ? 'Passed' : 'Blocked'}: </span>{check.message || statusLabel(check.rule)}</li>)}</ul>}
      {compact && <details className="text-sm text-ink">
        <summary className="inline-flex min-h-11 w-fit cursor-pointer items-center font-semibold text-indigo-600 underline decoration-1 underline-offset-4">Eligibility details</summary>
        <p className="mt-2">Standard allowance: {request.eligibility.standardAllowance} hours.</p>
        {passed.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{passed.map((check) => <li key={check.rule}><strong>Passed: </strong>{check.message || statusLabel(check.rule)}</li>)}</ul>}
      </details>}
    </section>;
  if (asSheet) {
    return <RecordSheet alignTop>
      <RecordRow label="Courses and cost">{courses}</RecordRow>
      {eligibility && <RecordRow label="Eligibility">{eligibility}</RecordRow>}
    </RecordSheet>;
  }
  return <div className="space-y-6">{courses}{eligibility}</div>;
}
