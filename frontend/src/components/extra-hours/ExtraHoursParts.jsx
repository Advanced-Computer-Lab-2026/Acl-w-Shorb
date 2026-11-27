// Parts shared by the extra-hours request page (ExtraHoursDetailPage) and the new-request page (ExtraHoursNewPage),
// so a request reads the same before and after it is submitted: the cost table and the eligibility checks.
import { Check, X } from 'lucide-react';
import { Fact, Facts } from '../requests/RequestReview';
import { checkLabel, money } from '../../constants/extraHours';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

// Tables in the course catalogue's style (tinted header band, navy rule, 15px rows).
export const tableCardClass = 'data-card record-table-surface overflow-x-auto !p-0';

const pricingLabel = (course) => (typeof course.isRepeated !== 'boolean' ? 'Not recorded' : course.isRepeated ? 'Repeated course' : 'New course');

// The courses and their cost, every column shown (no "Show pricing details" toggle) and the total on the last row.
export function CourseCostTable({ request }) {
  const currency = request.currency || 'EGP';
  return (
    <div className={tableCardClass} role="region" aria-label="Courses and cost" tabIndex={0}>
      <table className="record-table min-w-[36rem]">
        <caption className="sr-only">Requested courses and their cost in {currency}</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Pricing</th>
            <th scope="col" className="data-end">Hours</th>
            <th scope="col" className="data-end">Per hour</th>
            <th scope="col" className="data-end">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {request.courses.map((course) => (
            <tr key={course.course ?? course.id}>
              <th scope="row" className="!font-normal">
                <span className="block whitespace-nowrap font-semibold text-ink">{course.courseCode}</span>
                <span className="block text-ink">{course.courseName}</span>
              </th>
              <td className="whitespace-nowrap">{pricingLabel(course)}</td>
              <td className="data-end tabular-nums">{course.creditHours}</td>
              <td className="data-end whitespace-nowrap tabular-nums">{money(course.pricePerHour, currency)}</td>
              <td className="data-end whitespace-nowrap tabular-nums">{money(course.subtotal, currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" colSpan={2}>Total</th>
            <td className="data-end tabular-nums">{request.requestedHours}</td>
            <td />
            <td className="data-end whitespace-nowrap tabular-nums">{money(request.totalCost, currency)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// The hours the request is checked against, then every check with a tick or a cross (like the Bachelor
// project row on the student's profile), all visible instead of behind "Eligibility details".
export function Eligibility({ eligibility }) {
  const checks = eligibility.checks ?? [];
  return (
    <div className="space-y-4">
      {eligibility.bachelorSemester ? (
        <p className="max-w-prose text-ink">
          Bachelor semester: the project takes the {eligibility.standardAllowance}-hour standard allowance, so every course taken with it is extra hours.
          The 34-hour and three-hour limits do not apply; at most two core and two humanities courses can be taken with the project.
        </p>
      ) : (
        <Facts>
          <Fact label="Standard allowance"><span className="tabular-nums">{eligibility.standardAllowance} h</span></Fact>
          <Fact label="Resulting total"><span className="tabular-nums">{eligibility.resultingTotalHours} of {eligibility.maxTotalHours} h</span> <span className="text-muted">including other active requests</span></Fact>
        </Facts>
      )}
      {checks.length > 0 && (
        <ul className="space-y-2">
          {checks.map((check) => (
            <li key={check.rule} className="flex items-start gap-2 text-ink">
              {check.passed
                ? <Check aria-label="Passed" className="mt-1 h-4 w-4 shrink-0 text-emerald-700" />
                : <X aria-label="Blocked" className="mt-1 h-4 w-4 shrink-0 text-maroon" />}
              <span className={check.passed ? undefined : 'text-maroon'}>{checkLabel(check)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
