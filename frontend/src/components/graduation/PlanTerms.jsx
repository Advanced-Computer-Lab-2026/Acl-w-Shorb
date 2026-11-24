// A graduation plan read-only, term by term (Req 110 Coordinator view, Req 114 student view).
// `plan` is the review shape from graduationPlanReviewService.planView().
import { termLabel } from '../../constants/graduationPlans';
import { hoursLabel } from '../../utils/advising';

export default function PlanTerms({ plan }) {
  if (!plan.terms.length) return <p className="text-sm text-gray-500">No terms in this plan.</p>;
  return (
    <div className="space-y-4">
      <ol className="space-y-6">
        {plan.terms.map((term) => (
          <li key={`${term.academicYear}-${term.season}`} className="border-t-2 border-indigo-600">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#75818a] px-1 py-2.5">
              <h3 className="font-semibold text-indigo-600">{termLabel(term)}</h3>
              <p className="text-sm tabular-nums text-muted">
                {hoursLabel(term.totalHours)}{term.creditHourLimit != null ? ` of ${term.creditHourLimit} allowed` : ''}
              </p>
            </div>
            {term.courses.length ? (
              <ul className="divide-y divide-rule border-b border-rule">
                {term.courses.map((course) => (
                  <li key={course.id} className="flex items-baseline justify-between gap-4 px-1 py-3 text-[15px]">
                    <span className="min-w-0">
                      <span className="font-semibold text-ink">{course.code}</span>
                      {course.name && <span className="text-ink"> {course.name}</span>}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">{hoursLabel(course.creditHours)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="border-b border-rule px-1 py-3 text-muted">No courses in this term.</p>}
          </li>
        ))}
      </ol>
      {plan.exitExamCourse && (
        <p className="text-sm text-gray-700">
          <span className="font-medium">{plan.exitExamCourse.code}</span>
          {plan.exitExamCourse.name ? ` ${plan.exitExamCourse.name}` : ''} is covered by an approved exit exam instead of a term.
        </p>
      )}
    </div>
  );
}
