import { useEffect, useId, useState } from 'react';
import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import { exitExamApi } from '../../api/exitExamApi';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { DECISION_LABELS, termKey, termLabel } from '../../constants/graduationPlans';
import errorMessage from '../../utils/errorMessage';
import './GraduationPlanPage.css';

const INITIAL_STATE = { loading: true, plan: null, exam: null, error: '', examError: '' };

function PlanTerm({ term, initiallyOpen }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  const panelId = useId();

  return (
    <div>
      <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded((value) => !value)} className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 sm:px-6">
        <span>
          <span className="block font-serif text-xl font-semibold text-ink sm:text-2xl">{termLabel(term)}</span>
          <span className="mt-0.5 block text-sm text-muted">{term.courses.length} {term.courses.length === 1 ? 'course' : 'courses'}</span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-indigo-600 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <div id={panelId} className="graduation-term-expansion" data-expanded={expanded} inert={!expanded}>
        <div className="graduation-term-content">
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
        </div>
      </div>
    </div>
  );
}

function PlanTerms({ terms }) {
  return (
    <section aria-label="Courses by term" className="divide-y divide-rule rounded-sm border border-rule bg-white">
      {terms.map((term, index) => <PlanTerm key={termKey(term)} term={term} initiallyOpen={index === 0} />)}
    </section>
  );
}

function AcceptedPlan({ plan }) {
  return (
    plan.terms.length > 0 && <PlanTerms terms={plan.terms} />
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
      <PageShell title="Graduation plan" backTo={null}>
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
