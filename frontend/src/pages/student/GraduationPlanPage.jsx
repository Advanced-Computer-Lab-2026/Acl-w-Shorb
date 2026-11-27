import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import { exitExamApi } from '../../api/exitExamApi';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { DECISION_LABELS, formatDate, termKey, termLabel } from '../../constants/graduationPlans';
import errorMessage from '../../utils/errorMessage';

const INITIAL_STATE = { loading: true, plan: null, exam: null, error: '', examError: '' };

function PlanTerms({ terms }) {
  return (
    <section aria-label="Courses by term" className="divide-y divide-rule rounded-sm border border-rule bg-white">
      {terms.map((term, index) => (
        <details key={termKey(term)} open={index === 0} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span>
              <span className="block font-serif text-xl font-semibold text-ink sm:text-2xl">{termLabel(term)}</span>
              <span className="mt-0.5 block text-sm text-muted">{term.courses.length} {term.courses.length === 1 ? 'course' : 'courses'}</span>
            </span>
            <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-600 group-open:rotate-180" />
          </summary>
          {term.courses.length ? (
            <ul className="divide-y divide-rule px-5 pb-3 sm:px-6">
              {term.courses.map((course) => (
                <li key={course.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0 break-words">
                    {course.code && <span className="block text-xs text-muted">{course.code}</span>}
                    {course.name && <span className="block text-sm font-semibold text-ink">{course.name}</span>}
                  </div>
                  {course.creditHours != null && (
                    <span className="shrink-0 text-sm tabular-nums text-muted">
                      {course.creditHours} credit {course.creditHours === 1 ? 'hour' : 'hours'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted sm:px-6">No courses in this term.</p>
          )}
        </details>
      ))}
    </section>
  );
}

function AcceptedPlan({ plan }) {
  const courseCount = plan.terms.reduce((count, term) => count + term.courses.length, 0);
  const finalTerm = plan.terms.findLast((term) => term.courses.length > 0);

  return (
    <>
      <section aria-label="Plan acceptance" className="rounded-sm border border-rule border-l-[3px] border-l-indigo-600 bg-white px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-sm font-semibold text-[#285b46]">Accepted by the Coordinator</h2>
          {plan.decision?.decidedAt && <p className="text-sm text-muted">Accepted on <time dateTime={plan.decision.decidedAt}>{formatDate(plan.decision.decidedAt)}</time></p>}
        </div>
        {plan.decision?.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{plan.decision.note}</p>}
      </section>

      <dl className="grid divide-y divide-rule rounded-sm border border-rule bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <dt className="text-sm text-muted">Remaining requirements</dt>
          <dd className="mt-1 font-serif text-2xl font-semibold text-indigo-600">{courseCount + Number(Boolean(plan.exitExamCourse))}</dd>
          <dd className="text-sm text-muted">{courseCount} {courseCount === 1 ? 'course' : 'courses'}{plan.exitExamCourse && ' + 1 exit exam'}</dd>
        </div>
        <div className="px-5 py-4">
          <dt className="text-sm text-muted">Scheduled credit hours</dt>
          <dd className="mt-1 font-serif text-2xl font-semibold text-indigo-600">{plan.totalHours}</dd>
        </div>
        <div className="px-5 py-4">
          <dt className="text-sm text-muted">Final term with courses</dt>
          <dd className="mt-1 font-serif text-2xl font-semibold text-indigo-600">{finalTerm ? termLabel(finalTerm) : '—'}</dd>
        </div>
      </dl>

      {plan.terms.length > 0 && <PlanTerms terms={plan.terms} />}
    </>
  );
}

function ExitExamSummary({ exam, required }) {
  const statusClass = {
    approved: 'text-[#285b46]',
    rejected: 'text-maroon',
  }[exam.status] ?? 'text-muted';

  return (
    <section aria-labelledby="graduation-plan-exam" className="rounded-sm border border-rule border-t-[3px] border-t-indigo-600 bg-white px-5 py-4 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="graduation-plan-exam" className="font-serif text-2xl font-semibold text-ink">{required ? 'Complete an exit exam' : 'Exit exam request'}</h2>
        <p className={`text-sm font-semibold ${statusClass}`}>{DECISION_LABELS[exam.status] ?? exam.status}</p>
      </div>
      <p className="mt-2 break-words text-sm font-semibold text-ink">{[exam.courseCode, exam.courseName].filter(Boolean).join(' · ')}</p>
      <Link to="/student/exit-exams" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-600 underline underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
        View exit exam request <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </section>
  );
}

export default function MyGraduationPlanPage() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(INITIAL_STATE);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const update = (next) => {
      if (!signal.aborted) setState({ ...INITIAL_STATE, loading: false, ...next });
    };

    async function load() {
      let plan;
      try {
        plan = await graduationPlanApi.accepted({ signal });
      } catch (error) {
        update({ error: errorMessage(error, 'Your graduation plan could not be loaded.') });
        return;
      }
      if (signal.aborted) return;
      if (plan) {
        const course = plan.exitExamCourse;
        const exam = course ? { courseCode: course.code, courseName: course.name, status: 'approved' } : null;
        update({ plan, exam });
        return;
      }

      try {
        const [exam = null] = await exitExamApi.listMine({ signal });
        update({ exam });
      } catch (error) {
        update({ examError: errorMessage(error, 'Your exit exam requests could not be loaded.') });
      }
    }

    load();
    return () => controller.abort();
  }, [attempt]);

  const { loading, plan, exam, error, examError } = state;
  const retry = () => {
    setState(INITIAL_STATE);
    setAttempt((value) => value + 1);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageShell title="Graduation plan" backTo="/student" backLabel="Back to student home">
        {loading && (
          <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading graduation plan">
            <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin" />
          </div>
        )}
        {!loading && !error && (
          <div className="space-y-5">
            {plan ? <AcceptedPlan plan={plan} /> : (
              <section className="rounded-sm border border-rule bg-white px-5 py-12 text-center">
                <h2 className="font-serif text-2xl font-semibold text-ink">No accepted graduation plan yet</h2>
              </section>
            )}
            {exam && <ExitExamSummary exam={exam} required={Boolean(plan)} />}
          </div>
        )}
        {(error || examError) && (
          <div className="space-y-3">
            <Alert>{error || examError}</Alert>
            <Button variant="secondary" onClick={retry}>Try again</Button>
          </div>
        )}
      </PageShell>
    </div>
  );
}
