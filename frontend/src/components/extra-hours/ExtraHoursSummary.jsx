import { money, statusLabel } from '../../constants/extraHours';

export default function ExtraHoursSummary({ request }) {
  return <div className="space-y-6">
    <section aria-labelledby="requested-courses" className="space-y-3">
      <h2 id="requested-courses" className="text-xl font-semibold text-gray-900">Requested courses and cost</h2>
      <div className="overflow-x-auto rounded-xl border border-gray-200"><table className="w-full text-left text-sm">
        <caption className="sr-only">Itemized extra-hours request in Egyptian pounds</caption>
        <thead className="bg-gray-50 text-gray-700"><tr>{['Course', 'Pricing', 'Hours', 'Per hour', 'Subtotal'].map((label, i) => <th key={label} scope="col" className={`px-4 py-3 ${i > 1 ? 'text-right' : ''}`}>{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-200">{request.courses.map((course) => <tr key={course.course}>
          <th scope="row" className="px-4 py-3 font-medium text-gray-900"><span className="block whitespace-nowrap">{course.courseCode}</span><span className="block min-w-40 font-normal text-gray-600">{course.courseName}</span></th>
          <td className="px-4 py-3">{course.isRepeated ? 'Repeated course' : 'New course'}</td>
          <td className="px-4 py-3 text-right tabular-nums">{course.creditHours}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.pricePerHour)}</td>
          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(course.subtotal)}</td>
        </tr>)}</tbody>
        <tfoot className="border-t border-gray-200 bg-gray-50 font-semibold"><tr><th scope="row" colSpan={2} className="px-4 py-3">Total</th><td className="px-4 py-3 text-right tabular-nums">{request.requestedHours}</td><td /><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{money(request.totalCost)}</td></tr></tfoot>
      </table></div>
    </section>
    {request.eligibility && <section aria-labelledby="eligibility-checks" className="space-y-3">
      <h2 id="eligibility-checks" className="text-xl font-semibold text-gray-900">Eligibility checks</h2>
      {request.eligibility.bachelorSemester
        ? <p className="text-sm text-gray-600">Bachelor semester: the project takes the {request.eligibility.standardAllowance}-hour standard allowance, so every course taken with it is extra hours. The 34-hour and three-hour limits do not apply; at most two core and two humanities courses can be taken with the project.</p>
        : <p className="text-sm text-gray-600">Standard allowance: {request.eligibility.standardAllowance} hours. Resulting total, including other active requests: {request.eligibility.resultingTotalHours} of {request.eligibility.maxTotalHours} hours.</p>}
      <ul className="space-y-2 text-sm">{request.eligibility.checks.map((check) => <li key={check.rule} className={check.passed ? 'text-gray-700' : 'text-red-700'}><span className="font-semibold">{check.passed ? 'Passed' : 'Blocked'}: </span>{check.message || statusLabel(check.rule)}</li>)}</ul>
    </section>}
  </div>;
}
