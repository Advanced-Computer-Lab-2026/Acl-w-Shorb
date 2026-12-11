// Req 22, 25, 27: create and complete a course offering as a series of steps, like an application form:
// course -> who takes it -> teaching staff -> lectures / tutorials / labs -> review and publish.
// Choosing the course creates the draft; every later step saves into it, so the Administrator can stop at any
// step and continue later from the offerings list. Any step can be opened next from the list on the left;
// leaving a step with unsaved changes saves them first. The step is part of the URL: /admin/offerings/:id/setup/:step.
// Laid out like the catalogue's "Add a course": one card with the title, the step tabs, a scrolling step body and a
// pinned footer (Back, Save and exit, Continue).
import { useEffect, useRef, useState } from 'react';
import {
  Link, Navigate, useLocation, useNavigate, useParams,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import { ProblemText } from '../../components/ui/ProblemAlert';
import { StepFooter, StepNavigation } from '../../components/ui/StepRail';
import CourseStep, { CourseSummaryStep } from '../../components/offerings/setup/CourseStep';
import GroupsStep from '../../components/offerings/setup/GroupsStep';
import StaffStep from '../../components/offerings/setup/StaffStep';
import ClassesStep from '../../components/offerings/setup/ClassesStep';
import ReviewStep from '../../components/offerings/setup/ReviewStep';
import {
  nextOpenStep, publishBlockers, setupPath, setupSteps,
} from '../../components/offerings/offeringSteps';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import { OFFERING_STATUS, SLOT_TYPES } from '../../constants/courseOfferings';
import { textLinkClass } from '../../components/ui/oxford';
import '../RecordView.css';
import './CourseFormPage.css';

const listPath = (termId) => `/admin/offerings${termId ? `?term=${termId}` : ''}`;

// Step tabs show the label only (like "Add a course"); done / needs-fixing still show as a check or a maroon bar.
const tabsOf = (steps) => steps.map((step) => ({ ...step, summary: undefined }));

function SetupWizard({
  backTo, backLabel = 'Back to offerings', backState, title, meta, aside, steps, current, onSelect, disabled, bodyRef, children, footer,
}) {
  return (
    <div className="course-create">
      <BackLink to={backTo} state={backState}>{backLabel}</BackLink>
      <div className="record-view course-create-wizard">
        <div className="course-create-form">
          <div className="course-create-content">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <h1 className="record-title break-words">{title}</h1>
                {meta && <p className="record-muted mt-1">{meta}</p>}
              </div>
              {aside}
            </div>
            <div className="record-section">
              <StepNavigation steps={tabsOf(steps)} current={current} onSelect={onSelect} disabled={disabled} slidingIndicator />
            </div>
            <div ref={bodyRef} className="course-create-body space-y-6" role="region" aria-labelledby="step-heading" tabIndex={0}>
              {children}
            </div>
          </div>
          {footer}
        </div>
      </div>
    </div>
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
    { key: 'course', label: 'Course', done: false },
    { key: 'groups', label: 'Who takes it', done: false },
    { key: 'staff', label: 'Teaching staff', done: false },
    { key: 'classes', label: 'Classes', done: false },
    { key: 'review', label: 'Review', done: false },
  ];
  const backTo = listPath(initialTerm);

  const frame = (content, footer) => (
    <SetupWizard backTo={backTo} title="New course offering" steps={steps} current="course" onSelect={() => {}} disabled footer={footer}>
      {content}
    </SetupWizard>
  );

  if (!terms.list) {
    return frame(terms.error ? (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {terms.error}
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
      </p>
    ) : <p role="status" className="text-muted">Loading…</p>, null);
  }

  return (
    <CourseStep
      terms={terms.list}
      initialTermId={initialTerm}
      cancelTo={backTo}
      onCancel={() => navigate(backTo)}
      frame={frame}
      onCreated={(offering, { exit }) => {
        const where = offering.term?.name || 'the term';
        if (exit) navigate(listPath(offering.term?._id || initialTerm), { state: { flash: `${offering.courseCode} draft saved in ${where}. Continue it from the list whenever you like.` } });
        else navigate(setupPath(offering._id, 'groups'), { replace: true, state: { notice: `${offering.courseCode} draft created in ${where}.` } });
      }}
    />
  );
}

/** /admin/offerings/:id/setup/:step for an existing offering. */
function ExistingSetup({ id, step }) {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    offering, loading, error, notFound, reload, retry,
  } = useOfferingDetails(id);
  const cameFrom = location.state?.back; // the page the offering was opened from (hooks/useBackLink.js)
  const origin = cameFrom && { back: cameFrom };
  const stepRef = useRef(null);
  const bodyRef = useRef(null);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState(() => location.state?.notice || '');
  const [publishing, setPublishing] = useState(false);
  const [publishProblem, setPublishProblem] = useState(null);
  const [deleting, setDeleting] = useState({ open: false, loading: false, problem: null });

  // A notice passed by the previous page is shown once.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: location.state.back ? { back: location.state.back } : null });
  }, [location, navigate]);

  // A new step starts at the top with its heading focused, so keyboard and screen-reader users land on it.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo({ top: 0 });
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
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
  if (!current) return <Navigate to={setupPath(id, nextOpenStep(offering))} state={location.state} replace />;

  const index = steps.findIndex((s) => s.key === current);
  const next = steps[index + 1];
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const listTo = listPath(offering.term._id);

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
      // A step may return its own message (e.g. which classes were deleted along with it).
      if (typeof saved === 'string') message = `${saved}.`;
      else message = message || `${steps[index].label} saved.`;
    }
    // Within the setup the page stays mounted, so the message is set here; other pages read it from the state.
    if (to.startsWith(setupPath(id))) {
      setNotice(message || '');
      navigate(to, { state: origin });
    } else {
      navigate(to, message ? { state: { flash: message } } : undefined);
    }
  };
  const goStep = (key) => go(setupPath(id, key));
  const exit = () => go(listTo, `${offering.courseCode} ${published ? 'saved' : 'draft saved. Continue it from the list whenever you like'}.`);

  const onSaved = async () => { await reload(); };

  const setPublished = async (publish) => {
    if (publishing || (!publish && offering.unpublishBlockers?.length)) return;
    setPublishing(true);
    setPublishProblem(null);
    try {
      const { message } = await courseOfferingApi.setPublished(id, publish);
      if (publish) { navigate(`/admin/offerings/${id}`, { state: { ...origin, flash: message } }); return; }
      await reload();
      setNotice(message);
    } catch (err) {
      setPublishProblem(toProblem(err, `Could not ${publish ? 'publish' : 'unpublish'} the offering.`));
      await reload();
    } finally {
      setPublishing(false);
    }
  };

  const deleteDraft = async () => {
    if (deleting.loading || offering.deleteBlockers?.length) return;
    setDeleting((d) => ({ ...d, loading: true, problem: null }));
    try {
      const { message } = await courseOfferingApi.remove(id);
      navigate(listTo, { state: { flash: message } });
    } catch (err) {
      await reload();
      setDeleting({ open: true, loading: false, problem: toProblem(err, 'Could not delete the draft.') });
    }
  };

  const shared = {
    ref: stepRef, offering, readOnly: false, onSaved, onError: reload,
  };
  const prev = steps[index - 1];
  let content;
  if (current === 'course') {
    content = <CourseSummaryStep offering={offering} onDelete={published ? null : () => setDeleting({ open: true, loading: false, problem: null })} />;
  } else if (current === 'review') {
    content = <ReviewStep offering={offering} onGo={goStep} problem={publishProblem} />;
  } else {
    const Step = { groups: GroupsStep, staff: StaffStep }[current] || ClassesStep;
    content = <Step key={`${current}-${id}`} {...shared} type={SLOT_TYPES.includes(current) ? current : undefined} />;
  }

  // One footer for every step, laid out the same way: Back on the left, "Save and exit" and the main action on the
  // right. On the review the main action is Publish (or Unpublish once it is published).
  const back = prev ? { onBack: () => goStep(prev.key) } : {};
  let footer;
  if (current === 'review') {
    const blocked = !published && publishBlockers(offering).length > 0;
    footer = (
      <StepFooter
        {...back}
        onExit={exit}
        onContinue={() => setPublished(!published)}
        continueLabel={published ? 'Unpublish' : 'Publish'}
        continueDisabled={blocked}
        continueBlockers={published ? offering.unpublishBlockers : undefined}
        continueBlockedAction="unpublish"
        busy={publishing}
        busyLabel={published ? 'Unpublishing…' : 'Publishing…'}
        primary={!published}
        note={blocked ? 'Fix the items above to publish.' : null}
      />
    );
  } else {
    footer = <StepFooter {...back} onExit={exit} onContinue={() => goStep(next.key)} busy={leaving} />;
  }

  return (
    <>
      <SetupWizard
        backTo={cameFrom ? cameFrom.to : listTo}
        backLabel={cameFrom?.label}
        backState={cameFrom?.state}
        title={`${published ? 'Edit' : 'Set up'} ${offering.courseCode} ${offering.course?.name || ''}`}
        meta={`${offering.term.name} · ${published ? 'Published' : 'Draft'}`}
        aside={<Link to={`/admin/offerings/${id}`} state={origin} className={textLinkClass}>View offering</Link>}
        steps={steps}
        current={current}
        onSelect={goStep}
        disabled={leaving}
        bodyRef={bodyRef}
        footer={footer}
      >
        {notice && <TransientStatus message={notice} onDismiss={setNotice} />}
        {content}
      </SetupWizard>

      <ConfirmDialog
        compact
        open={deleting.open}
        title={`Delete ${offering.courseCode} from ${offering.term.name}?`}
        confirmLabel="Delete draft"
        loading={deleting.loading}
        confirmDisabled={Boolean(offering.deleteBlockers?.length)}
        error={deleting.problem && <ProblemText problem={deleting.problem} />}
        onConfirm={deleteDraft}
        onCancel={() => setDeleting({ open: false, loading: false, problem: null })}
      >
        This action is irreversible.
      </ConfirmDialog>
    </>
  );
}

export default function CourseOfferingSetupPage() {
  const { id, step } = useParams();
  if (!id) return <NewOffering />;
  return <ExistingSetup key={id} id={id} step={step} />;
}
