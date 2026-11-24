// Req 22, 25, 27: create and complete a course offering as a series of steps, like an application form:
// course -> who takes it -> teaching staff -> lectures / tutorials / labs -> review and publish.
// Choosing the course creates the draft; every later step saves into it, so the Administrator can stop at any
// step and continue later from the offerings list. Any step can be opened next from the list on the left;
// leaving a step with unsaved changes saves them first. The step is part of the URL: /admin/offerings/:id/setup/:step.
import { useEffect, useRef, useState } from 'react';
import {
  Link, Navigate, useLocation, useNavigate, useParams,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ProblemText } from '../../components/ui/ProblemAlert';
import StepRail, { StepFooter } from '../../components/offerings/setup/StepRail';
import CourseStep, { CourseSummaryStep } from '../../components/offerings/setup/CourseStep';
import GroupsStep from '../../components/offerings/setup/GroupsStep';
import StaffStep from '../../components/offerings/setup/StaffStep';
import ClassesStep from '../../components/offerings/setup/ClassesStep';
import ReviewStep from '../../components/offerings/setup/ReviewStep';
import { nextOpenStep, setupPath, setupSteps } from '../../components/offerings/offeringSteps';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import { OFFERING_STATUS, SLOT_TYPES } from '../../constants/courseOfferings';
import { textLinkClass } from '../../components/ui/oxford';

const listPath = (termId) => `/admin/offerings${termId ? `?term=${termId}` : ''}`;

function Header({
  backTo, title, meta, aside,
}) {
  return (
    <header className="space-y-4 border-b border-rule pb-6">
      <Link to={backTo} className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Course offerings</Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-ink">{title}</h1>
          {meta && <p className="mt-2 text-muted">{meta}</p>}
        </div>
        {aside}
      </div>
    </header>
  );
}

// Below lg the step list folds into one line ("Step 3 of 7 · Teaching staff") that opens the full list.
function Steps({
  steps, current, onSelect, disabled,
}) {
  const index = steps.findIndex((s) => s.key === current);
  return (
    <>
      <details className="border-y border-rule lg:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink">
          Step {index + 1} of {steps.length} · {steps[index]?.label}
          <span className="ml-auto font-normal text-indigo-600 underline underline-offset-4">All steps</span>
        </summary>
        <div className="pb-4"><StepRail steps={steps} current={current} onSelect={onSelect} disabled={disabled} /></div>
      </details>
      <div className="hidden lg:block"><StepRail steps={steps} current={current} onSelect={onSelect} disabled={disabled} /></div>
    </>
  );
}

/** /admin/offerings/new: step 1 only; the other steps open once the draft exists. */
function NewOffering() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialTerm = new URLSearchParams(location.search).get('term');
  const [terms, setTerms] = useState({ list: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    courseOfferingApi.listTerms()
      .then((list) => { if (!cancelled) setTerms({ list, error: null }); })
      .catch((err) => { if (!cancelled) setTerms({ list: null, error: errorMessage(err, 'Could not load the academic terms.') }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const steps = [
    { key: 'course', label: 'Course', summary: 'Choose the course and term', done: false },
    { key: 'groups', label: 'Who takes it', summary: 'Filled in from the catalogue', done: false },
    { key: 'staff', label: 'Teaching staff', summary: 'Doctors and TAs', done: false },
    { key: 'classes', label: 'Lectures, tutorials, labs', summary: 'Days, times, rooms and seats', done: false },
    { key: 'review', label: 'Review and publish', summary: 'See the whole draft', done: false },
  ];
  const backTo = listPath(initialTerm);

  return (
    <div className="space-y-8">
      <Header backTo={backTo} title="New course offering" meta="Saved as a draft after the first step. Stop whenever you like and continue later." />
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Steps steps={steps} current="course" onSelect={() => {}} disabled />
        <section aria-labelledby="step-heading" className="min-w-0">
          {terms.error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
              {terms.error}
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
            </p>
          )}
          {!terms.list && !terms.error && <p role="status" className="text-muted">Loading…</p>}
          {terms.list && (
            <CourseStep
              terms={terms.list}
              initialTermId={initialTerm}
              cancelTo={backTo}
              onCancel={() => navigate(backTo)}
              onCreated={(offering) => navigate(setupPath(offering._id, 'groups'), { replace: true, state: { notice: `${offering.courseCode} draft created in ${offering.term?.name || 'the term'}.` } })}
            />
          )}
        </section>
      </div>
    </div>
  );
}

/** /admin/offerings/:id/setup/:step for an existing offering. */
function ExistingSetup({ id, step }) {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    offering, loading, error, notFound, reload, retry,
  } = useOfferingDetails(id);
  const stepRef = useRef(null);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState(() => location.state?.notice || '');
  const [publishing, setPublishing] = useState(false);
  const [publishProblem, setPublishProblem] = useState(null);
  const [deleting, setDeleting] = useState({ open: false, loading: false, problem: null });

  // A notice passed by the previous page is shown once.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  // A new step starts at the top with its heading focused, so keyboard and screen-reader users land on it.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo({ top: 0 });
    document.getElementById('step-heading')?.focus({ preventScroll: true });
  }, [step]);

  if (!offering) {
    if (loading) return <p role="status" className="py-16 text-muted">Loading the offering…</p>;
    return (
      <div role="alert" className="space-y-3">
        <Link to="/admin/offerings" className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Course offerings</Link>
        <h1 className="font-serif text-4xl font-semibold text-ink">{notFound ? 'Offering not found' : "Couldn't load the offering"}</h1>
        <p className="max-w-prose text-muted">{notFound ? 'It may have been deleted.' : error}</p>
        {!notFound && <button type="button" onClick={retry} className={textLinkClass}>Try again</button>}
      </div>
    );
  }

  // An ended term is read-only: there is nothing to set up, so its offering page is shown instead.
  if (offering.termEnded) return <Navigate to={`/admin/offerings/${id}`} replace />;

  const steps = setupSteps(offering);
  const current = steps.find((s) => s.key === step)?.key;
  if (!current) return <Navigate to={setupPath(id, nextOpenStep(offering))} replace />;

  const index = steps.findIndex((s) => s.key === current);
  const next = steps[index + 1];
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const backTo = listPath(offering.term._id);

  // Leaving a step saves what was changed in it first; if that fails the step stays open with the problem shown.
  const go = async (to, exitMessage) => {
    if (leaving) return;
    const handle = stepRef.current;
    let message = exitMessage;
    if (handle?.isDirty()) {
      setLeaving(true);
      const saved = await handle.save();
      setLeaving(false);
      if (!saved) return;
      message = message || `${steps[index].label} saved.`;
    }
    // Within the setup the page stays mounted, so the message is set here; other pages read it from the state.
    if (to.startsWith(setupPath(id))) {
      setNotice(message || '');
      navigate(to);
    } else {
      navigate(to, message ? { state: { flash: message } } : undefined);
    }
  };
  const goStep = (key) => go(setupPath(id, key));
  const exit = () => go(backTo, `${offering.courseCode} ${published ? 'saved' : 'draft saved. Continue it from the list whenever you like'}.`);

  const onSaved = async () => { await reload(); };

  const setPublished = async (publish) => {
    setPublishing(true);
    setPublishProblem(null);
    try {
      const { message } = await courseOfferingApi.setPublished(id, publish);
      if (publish) { navigate(`/admin/offerings/${id}`, { state: { flash: message } }); return; }
      await reload();
      setNotice(message);
    } catch (err) {
      setPublishProblem(toProblem(err, `Could not ${publish ? 'publish' : 'unpublish'} the offering.`));
      reload();
    } finally {
      setPublishing(false);
    }
  };

  const deleteDraft = async () => {
    setDeleting((d) => ({ ...d, loading: true, problem: null }));
    try {
      const { message } = await courseOfferingApi.remove(id);
      navigate(backTo, { state: { flash: message } });
    } catch (err) {
      setDeleting({ open: true, loading: false, problem: toProblem(err, 'Could not delete the draft.') });
    }
  };

  const shared = {
    ref: stepRef, offering, readOnly: false, onSaved, onError: reload,
  };
  let content;
  if (current === 'course') {
    content = <CourseSummaryStep offering={offering} onContinue={() => goStep(next.key)} onExit={() => navigate(backTo)} onDelete={published ? null : () => setDeleting({ open: true, loading: false, problem: null })} />;
  } else if (current === 'review') {
    content = <ReviewStep offering={offering} onGo={goStep} onPublish={() => setPublished(true)} onUnpublish={() => setPublished(false)} publishing={publishing} problem={publishProblem} />;
  } else {
    const Step = { groups: GroupsStep, staff: StaffStep }[current] || ClassesStep;
    content = (
      <div className="space-y-10">
        <Step key={`${current}-${id}`} {...shared} type={SLOT_TYPES.includes(current) ? current : undefined} />
        <StepFooter
          onContinue={() => goStep(next.key)}
          continueLabel={next.key === 'review' ? 'Save and review' : `Save and continue to ${next.label.toLowerCase()}`}
          onExit={exit}
          busy={leaving}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Header
        backTo={backTo}
        title={`${published ? 'Edit' : 'Set up'} ${offering.courseCode} ${offering.course?.name || ''}`}
        meta={`${offering.term.name} · ${published ? 'Published' : 'Draft, saved as you go'}`}
        aside={<Link to={`/admin/offerings/${id}`} className={textLinkClass}>View offering</Link>}
      />

      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Steps steps={steps} current={current} onSelect={goStep} disabled={leaving} />
        <section aria-labelledby="step-heading" className="min-w-0 space-y-6">
          {notice && <p role="status" className="font-semibold text-emerald-800">{notice}</p>}
          {content}
        </section>
      </div>

      <ConfirmDialog
        open={deleting.open}
        title={`Delete the ${offering.courseCode} draft?`}
        confirmLabel="Delete draft"
        loading={deleting.loading}
        error={deleting.problem && <ProblemText problem={deleting.problem} />}
        onConfirm={deleteDraft}
        onCancel={() => setDeleting({ open: false, loading: false, problem: null })}
      >
        {offering.sections.length ? `Its ${offering.sections.length} group${offering.sections.length === 1 ? '' : 's'} go with it. ` : ''}This can&apos;t be undone.
      </ConfirmDialog>
    </div>
  );
}

export default function CourseOfferingSetupPage() {
  const { id, step } = useParams();
  if (!id) return <NewOffering />;
  return <ExistingSetup key={id} id={id} step={step} />;
}
