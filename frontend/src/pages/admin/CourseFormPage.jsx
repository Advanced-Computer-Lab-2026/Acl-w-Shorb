// Reqs 18 and 20: add a course (/admin/courses/new) or edit one (/admin/courses/:id/edit).
// Logic lives in useCourseForm().
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, BookX, Hash } from 'lucide-react';
import useCourseForm from '../../hooks/useCourseForm';
import Alert from '../../components/ui/Alert';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { StepNavigation } from '../../components/ui/StepRail';
import { controlClass, fieldLabelClass, primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import PlacementsEditor from '../../components/courses/PlacementsEditor';
import PrerequisitePicker from '../../components/courses/PrerequisitePicker';
import CourseFormReview from '../../components/courses/CourseFormReview';
import {
  COURSE_TYPE_LABELS, FACULTY_LABELS, SEASON_LABELS, toOptions,
} from '../../constants/courses';
import '../RecordView.css';
import './CourseFormPage.css';

const STATIONS = [
  { key: 'basics', label: 'Course basics', fields: ['code', 'name'] },
  { key: 'hours', label: 'Teaching hours', fields: ['hours'] },
  { key: 'curriculum', label: 'Curriculum and offering', fields: ['placements', 'offeringSeasons'] },
  { key: 'optional', label: 'Optional details', fields: ['prerequisites'] },
  { key: 'review', label: 'Review', fields: [] },
];
const REVIEW = STATIONS.length - 1;

function Section({ title, embedded, children }) {
  if (embedded) return <div className="space-y-5">{children}</div>;
  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

function FieldError({ message }) {
  if (!message) return null;
  return <p role="alert" className="text-sm text-maroon">{message}</p>;
}

function CourseForm({ id }) {
  const navigate = useNavigate();
  const location = useLocation();
  const descriptionId = useId();
  const topRef = useRef(null);
  const wizardContent = useRef(null);
  const stepBody = useRef(null);
  const stepHeading = useRef(null);
  const previousStep = useRef(0);
  const [step, setStep] = useState(0);
  const [furthestStep, setFurthestStep] = useState(0);
  const [returnToReview, setReturnToReview] = useState(false);
  const catalogueSearch = location.state?.catalogueSearch || '';

  // replace: the form leaves the history once saved, so the browser's Back doesn't reopen it.
  const flow = useCourseForm(id, {
    onSaved: ({ id: savedId, message }) => navigate(`/admin/courses/${savedId}`, { replace: true, state: { catalogueSearch, notice: message } }),
  });
  const { form, errors } = flow;
  const appearance = flow.isEdit ? undefined : 'portal';

  // Bring the message at the top into view when saving fails.
  useEffect(() => {
    if (flow.error) topRef.current?.scrollIntoView({ behavior: id ? 'smooth' : 'instant', block: 'center' });
  }, [flow.error, id]);
  useEffect(() => {
    if (previousStep.current !== step) {
      if (wizardContent.current) wizardContent.current.scrollTop = 0;
      if (stepBody.current) stepBody.current.scrollTop = 0;
      stepHeading.current?.focus();
    }
    previousStep.current = step;
  }, [step]);

  // Edit -> back to the course; create -> back to the catalogue (with its filters).
  const backTo = flow.isEdit ? `/admin/courses/${id}` : `/admin/courses${catalogueSearch}`;
  const backLabel = flow.isEdit ? 'Back to course' : 'Back to catalogue';
  const backLink = <BackLink to={backTo} state={{ catalogueSearch }}>{backLabel}</BackLink>;
  const goBack = () => navigate(backTo, { state: { catalogueSearch } });

  if (flow.loading) {
    return (
      <div className="space-y-6">
        {backLink}
        <div className="h-96 rounded-2xl bg-white border border-gray-200 animate-pulse" role="status" aria-label="Loading course" />
      </div>
    );
  }
  if (flow.notFound || flow.archived) {
    return (
      <div className="space-y-6">
        {backLink}
        <EmptyState
          icon={BookX}
          title={flow.archived ? `${flow.originalCode} was deleted` : 'Course not found'}
          description={flow.archived ? 'Deleted courses are kept for past records and cannot be edited.' : 'The link may be wrong, or the course no longer exists.'}
          action={<Button variant="secondary" onClick={goBack}>{backLabel}</Button>}
        />
      </div>
    );
  }
  if (flow.loadError) {
    return (
      <div className="space-y-6">
        {backLink}
        <Alert>{flow.loadError}</Alert>
      </div>
    );
  }

  const sections = [
      <Section key="basics" title="Basic information" embedded={!flow.isEdit}>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField appearance={appearance} label="Course code" icon={flow.isEdit ? Hash : undefined} value={form.code} onChange={(v) => flow.setField('code', v)} error={errors.code} placeholder="CSEN 301" />
          <TextField appearance={appearance} label="Course name" icon={flow.isEdit ? BookOpen : undefined} value={form.name} onChange={(v) => flow.setField('name', v)} error={errors.name} placeholder="Data Structures and Algorithms" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField appearance={appearance} label="Course type" value={form.courseType} onChange={(v) => flow.setField('courseType', v)} options={toOptions(COURSE_TYPE_LABELS)} />
          <SelectField appearance={appearance} label="Faculty" value={form.faculty} onChange={(v) => flow.setField('faculty', v)} options={toOptions(FACULTY_LABELS)} />
        </div>
      </Section>,

      <Section key="hours" title="Hours" embedded={!flow.isEdit}>
        <div className={flow.isEdit ? 'grid grid-cols-2 gap-5 sm:grid-cols-4 sm:items-end' : 'grid gap-5 sm:grid-cols-3'}>
          <TextField appearance={appearance} label="Lecture hours" type="number" min="0" step="1" inputMode="numeric" value={form.lecture} onChange={(v) => flow.setHours('lecture', v)} />
          <TextField appearance={appearance} label="Tutorial hours" type="number" min="0" step="1" inputMode="numeric" value={form.tutorial} onChange={(v) => flow.setHours('tutorial', v)} />
          <TextField appearance={appearance} label="Lab hours" type="number" min="0" step="1" inputMode="numeric" value={form.lab} onChange={(v) => flow.setHours('lab', v)} />
          {flow.isEdit && (
            <div className="rounded-xl bg-indigo-600 p-4 text-center text-white" aria-live="polite">
              <p className="text-2xl font-bold">{flow.totalHours}</p>
              <p className="mt-1 text-xs font-medium text-indigo-100">Credit hours</p>
            </div>
          )}
        </div>
        {flow.isEdit && <p className="text-sm text-gray-500">Credit hours = lecture + tutorial + lab. 2 hours = 1 weekly session.</p>}
        <FieldError message={errors.hours} />
      </Section>,

      <Section key="curriculum" title="Where and when it is taught" embedded={!flow.isEdit}>
        <PlacementsEditor
          appearance={appearance}
          placements={form.placements}
          error={errors.placements}
          onChange={flow.updatePlacement}
          onAdd={flow.addPlacement}
          onRemove={flow.removePlacement}
        />
        <fieldset className="space-y-3">
          <legend className={appearance ? 'sr-only' : 'text-sm font-semibold text-gray-700'}>Offered in</legend>
          <div className="flex flex-wrap gap-5">
            {Object.entries(SEASON_LABELS).map(([value, label]) => (
              <label key={value} className={`inline-flex cursor-pointer items-center gap-2 text-sm ${appearance ? 'text-ink' : 'text-gray-700'}`}>
                <input
                  type="checkbox"
                  checked={form.offeringSeasons.includes(value)}
                  onChange={() => flow.toggleSeason(value)}
                  className="h-4 w-4 accent-indigo-600"
                />
                {label}
              </label>
            ))}
          </div>
          <FieldError message={errors.offeringSeasons} />
        </fieldset>
      </Section>,

      <Section key="optional" title="Prerequisites and description" embedded={!flow.isEdit}>
        <Alert variant="warning">{flow.optionsError}</Alert>
        <PrerequisitePicker
          appearance={appearance}
          selected={form.prerequisites}
          options={flow.prerequisiteOptions}
          error={errors.prerequisites}
          onAdd={flow.addPrerequisite}
          onRemove={flow.removePrerequisite}
        />
        <label className={`inline-flex cursor-pointer items-center gap-2 text-sm ${appearance ? 'text-ink' : 'font-medium text-gray-700'}`}>
          <input
            type="checkbox"
            checked={form.isBachelorProject}
            onChange={(e) => flow.setField('isBachelorProject', e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          This is the bachelor project
        </label>
        <div className={appearance ? 'space-y-1' : 'space-y-2'}>
          <label htmlFor={descriptionId} className={appearance ? fieldLabelClass : 'text-sm font-semibold text-gray-700 block'}>
            Description{flow.isEdit && <span className="ml-1 font-normal text-gray-500">(optional)</span>}
          </label>
          <textarea
            id={descriptionId}
            rows={4}
            value={form.description}
            onChange={(e) => flow.setField('description', e.target.value)}
            placeholder="What the course covers"
            className={appearance ? `${controlClass()} resize-y py-2.5` : 'block w-full px-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all'}
          />
        </div>
      </Section>,
  ];

  if (flow.isEdit) {
    return (
      <form onSubmit={(event) => { event.preventDefault(); if (!flow.saving) flow.submit(); }} noValidate className="space-y-6">
        {backLink}
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Edit {flow.originalCode}</h1>
          <p className="text-gray-500 mt-2">Change what you need, then save.</p>
        </div>
        <div ref={topRef}><Alert>{flow.error}</Alert></div>
        {sections}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={goBack} disabled={flow.saving}>Cancel</Button>
          <Button type="submit" loading={flow.saving} loadingText="Saving…">Save changes</Button>
        </div>
      </form>
    );
  }

  const rail = STATIONS.map((station, index) => ({
    ...station,
    locked: index > furthestStep,
    done: index < furthestStep,
    attention: station.fields.some((field) => errors[field]),
  }));

  const editReviewStep = (index) => {
    setReturnToReview(true);
    setStep(index);
  };

  const firstInvalidStep = (before) => {
    const invalid = flow.validateFields(STATIONS.slice(0, before).flatMap(({ fields }) => fields));
    return STATIONS.findIndex(({ fields }) => fields.some((field) => invalid.includes(field)));
  };

  const selectStep = (key) => {
    const next = STATIONS.findIndex((station) => station.key === key);
    if (flow.saving || next < 0 || next > furthestStep || next === step) return;
    const invalid = next > step ? firstInvalidStep(next) : -1;
    setReturnToReview(next !== REVIEW && (returnToReview || step === REVIEW));
    setStep(invalid >= 0 ? invalid : next);
  };

  const advance = (event) => {
    event.preventDefault();
    if (flow.saving) return;
    const target = returnToReview || step === REVIEW ? REVIEW : step + 1;
    const invalid = firstInvalidStep(target);
    if (invalid >= 0) {
      const activeForm = event.currentTarget;
      setStep(invalid);
      requestAnimationFrame(() => (activeForm.querySelector('[aria-invalid="true"]') || stepHeading.current)?.focus());
      return;
    }
    if (step === REVIEW) {
      flow.submit();
      return;
    }
    setFurthestStep((previous) => Math.max(previous, target));
    setReturnToReview(false);
    setStep(target);
  };

  return (
    <div className="course-create">
      {backLink}
      <div className="record-view course-create-wizard">
        <form onSubmit={advance} noValidate className="course-create-form" aria-labelledby="step-heading">
          <div ref={wizardContent} className="course-create-content">
            <h1 className="record-title">Add a course</h1>
            <div className="record-section">
              <StepNavigation steps={rail} current={STATIONS[step].key} onSelect={selectStep} disabled={flow.saving} slidingIndicator />
            </div>
            <h2 id="step-heading" ref={stepHeading} className="sr-only" tabIndex={-1}>{STATIONS[step].label}</h2>
            <div ref={stepBody} className="course-create-body space-y-4" role="region" aria-labelledby="step-heading" tabIndex={0}>
              {flow.error && <p ref={topRef} role="alert" className="record-error text-sm">{flow.error}</p>}
              {step === REVIEW ? (
                <CourseFormReview form={form} totalHours={flow.totalHours} onEdit={editReviewStep} disabled={flow.saving} />
              ) : sections[step]}
            </div>
          </div>
          <div className="course-create-actions">
            {(step > 0 || returnToReview) && (
              <button type="button" className={`${textLinkClass} course-create-back`} onClick={() => {
                setStep(returnToReview ? REVIEW : step - 1);
                setReturnToReview(false);
              }} disabled={flow.saving}>Back</button>
            )}
            <div className="course-create-primary-actions">
              <button type="button" className={textLinkClass} onClick={goBack} disabled={flow.saving}>Cancel</button>
              <button type="submit" className={`${primaryButtonClass} course-create-continue`} disabled={flow.saving}>
                {flow.saving ? 'Creating…' : step === REVIEW ? 'Create course' : returnToReview ? 'Return to review' : 'Continue'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// key gives each course (and "new") a fresh form, so values never carry over between them.
export default function CourseFormPage() {
  const { id } = useParams();
  return <CourseForm key={id || 'new'} id={id} />;
}
