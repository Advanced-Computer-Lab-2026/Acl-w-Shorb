// Reqs 18 and 20: add a course (/admin/courses/new) or edit one (/admin/courses/:id/edit).
// Logic lives in useCourseForm().
// Add: one page that grows. Each "Continue" checks what is shown so far and adds the next section underneath;
// the last one turns it into "Create course". The tabs at the top jump to a section and follow the scroll.
// Edit: the whole course as a record sheet of fields.
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import useCourseForm from '../../hooks/useCourseForm';
import BackLink from '../../components/ui/BackLink';
import { SelectField, TextField } from '../../components/ui/FormFields';
import {
  RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import { StepNavigation } from '../../components/ui/StepRail';
import { controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import PlacementsEditor from '../../components/courses/PlacementsEditor';
import PrerequisitePicker from '../../components/courses/PrerequisitePicker';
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
];
const LAST = STATIONS.length - 1;
const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// A part of the form: one step of the "Add a course" wizard, or one row of the edit page's record sheet.
function Section({ title, embedded, children }) {
  if (embedded) return <div className="space-y-5">{children}</div>;
  return <RecordRow label={title}><div className="max-w-3xl space-y-5">{children}</div></RecordRow>;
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
  const sectionRefs = useRef([]);
  const shownBefore = useRef(0);
  const [shown, setShown] = useState(0); // index of the last section on the page
  const [inView, setInView] = useState(0); // the section the tabs mark as current
  const catalogueSearch = location.state?.catalogueSearch || '';

  // replace: the form leaves the history once saved, so the browser's Back doesn't reopen it.
  const flow = useCourseForm(id, {
    onSaved: ({ id: savedId, message }) => navigate(`/admin/courses/${savedId}`, { replace: true, state: { catalogueSearch, notice: message } }),
  });
  const { form, errors } = flow;
  const appearance = 'portal';

  // Bring the message at the top into view when saving fails.
  useEffect(() => {
    if (flow.error) topRef.current?.scrollIntoView({ behavior: id ? 'smooth' : 'instant', block: 'center' });
  }, [flow.error, id]);
  // A section just added: bring it to the top and move focus to its heading.
  useEffect(() => {
    if (shown > shownBefore.current) {
      const section = sectionRefs.current[shown];
      section?.scrollIntoView({ block: 'start', behavior: smooth() });
      section?.querySelector('h2')?.focus({ preventScroll: true });
      setInView(shown);
    }
    shownBefore.current = shown;
  }, [shown]);

  // Edit -> back to the course; create -> back to the catalogue (with its filters).
  const backTo = flow.isEdit ? `/admin/courses/${id}` : `/admin/courses${catalogueSearch}`;
  const backLabel = flow.isEdit ? 'Back to course' : 'Back to catalogue';
  const backLink = <BackLink to={backTo} state={{ catalogueSearch }}>{backLabel}</BackLink>;
  const goBack = () => navigate(backTo, { state: { catalogueSearch } });

  if (flow.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} /><ReviewLoading label="Loading the course…" /></>;
  if (flow.notFound || flow.archived) {
    return (
      <ReviewUnavailable
        backTo={backTo}
        title={flow.archived ? `${flow.originalCode} was deleted` : 'Course not found'}
        message={flow.archived ? 'Deleted courses are kept for past records and cannot be edited.' : 'The link may be wrong, or the course no longer exists.'}
      />
    );
  }
  if (flow.loadError) return <ReviewUnavailable backTo={backTo} title="Could not load the course" message={flow.loadError} />;

  const sections = [
      <Section key="basics" title="Course" embedded={!flow.isEdit}>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField appearance={appearance} label="Course code" value={form.code} onChange={(v) => flow.setField('code', v)} error={errors.code} placeholder="CSEN 301" />
          <TextField appearance={appearance} label="Course name" value={form.name} onChange={(v) => flow.setField('name', v)} error={errors.name} placeholder="Data Structures and Algorithms" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField appearance={appearance} label="Course type" value={form.courseType} onChange={(v) => flow.setField('courseType', v)} options={toOptions(COURSE_TYPE_LABELS)} />
          <SelectField appearance={appearance} label="Faculty" value={form.faculty} onChange={(v) => flow.setField('faculty', v)} options={toOptions(FACULTY_LABELS)} />
        </div>
      </Section>,

      <Section key="hours" title="Hours" embedded={!flow.isEdit}>
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField appearance={appearance} label="Lecture hours" type="number" min="0" step="1" inputMode="numeric" value={form.lecture} onChange={(v) => flow.setHours('lecture', v)} />
          <TextField appearance={appearance} label="Tutorial hours" type="number" min="0" step="1" inputMode="numeric" value={form.tutorial} onChange={(v) => flow.setHours('tutorial', v)} />
          <TextField appearance={appearance} label="Lab hours" type="number" min="0" step="1" inputMode="numeric" value={form.lab} onChange={(v) => flow.setHours('lab', v)} />
        </div>
        <p aria-live="polite" className="text-sm text-muted">
          Credit hours: <span className="font-semibold tabular-nums text-ink">{flow.totalHours}</span> (lecture + tutorial + lab; 2 hours = 1 weekly class)
        </p>
        <FieldError message={errors.hours} />
      </Section>,

      <Section key="curriculum" title="Curriculum" embedded={!flow.isEdit}>
        <PlacementsEditor
          appearance={appearance}
          placements={form.placements}
          error={errors.placements}
          onChange={flow.updatePlacement}
          onAdd={flow.addPlacement}
          onRemove={flow.removePlacement}
        />
        <fieldset className="space-y-3">
          <legend className={fieldLabelClass}>Offered in</legend>
          <div className="flex flex-wrap gap-5">
            {Object.entries(SEASON_LABELS).map(([value, label]) => (
              <label key={value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-ink">
                <input
                  type="checkbox"
                  checked={form.offeringSeasons.includes(value)}
                  onChange={() => flow.toggleSeason(value)}
                  className="ml-1 h-4 w-4 shrink-0 accent-[#121752]"
                />
                {label}
              </label>
            ))}
          </div>
          <FieldError message={errors.offeringSeasons} />
        </fieldset>
      </Section>,

      <Section key="optional" title="Details" embedded={!flow.isEdit}>
        {flow.optionsError && <p role="alert" className="text-sm text-maroon">{flow.optionsError}</p>}
        <PrerequisitePicker
          appearance={appearance}
          selected={form.prerequisites}
          options={flow.prerequisiteOptions}
          error={errors.prerequisites}
          onAdd={flow.addPrerequisite}
          onRemove={flow.removePrerequisite}
        />
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-ink">
          <input
            type="checkbox"
            checked={form.isBachelorProject}
            onChange={(e) => flow.setField('isBachelorProject', e.target.checked)}
            className="ml-1 h-4 w-4 shrink-0 accent-[#121752]"
          />
          This is the bachelor project
        </label>
        <div className="space-y-1">
          <label htmlFor={descriptionId} className={fieldLabelClass}>
            Description <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id={descriptionId}
            rows={4}
            value={form.description}
            onChange={(e) => flow.setField('description', e.target.value)}
            placeholder="What the course covers"
            className={`${controlClass()} resize-y py-2.5`}
          />
        </div>
      </Section>,
  ];

  // Edit: the whole course on one page, as a record sheet of fields, laid out like the course page itself.
  if (flow.isEdit) {
    return (
      <form onSubmit={(event) => { event.preventDefault(); if (!flow.saving) flow.submit(); }} noValidate className="min-w-0 space-y-6">
        <ReviewHeader backTo={backTo} backState={{ catalogueSearch }} backLabel={backLabel} title={`Edit ${flow.originalCode}`} />
        {flow.error && <p ref={topRef} role="alert" className="text-maroon">{flow.error}</p>}
        <RecordSheet>{sections}</RecordSheet>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={goBack} disabled={flow.saving} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={flow.saving} className={primaryButtonClass}>{flow.saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    );
  }

  const firstInvalid = (upTo) => {
    const invalid = flow.validateFields(STATIONS.slice(0, upTo + 1).flatMap(({ fields }) => fields));
    return STATIONS.findIndex(({ fields }) => fields.some((field) => invalid.includes(field)));
  };

  const rail = STATIONS.map((station, index) => ({
    ...station,
    locked: index > shown,
    done: index < shown && !station.fields.some((field) => errors[field]),
    attention: station.fields.some((field) => errors[field]),
  }));

  const jumpTo = (key) => {
    const index = STATIONS.findIndex((station) => station.key === key);
    if (index < 0 || index > shown) return;
    const section = sectionRefs.current[index];
    section?.scrollIntoView({ block: 'start', behavior: smooth() });
    section?.querySelector('h2')?.focus({ preventScroll: true });
    setInView(index);
  };

  // The tabs follow the scroll: the current section is the last one whose top has reached the top of the view.
  const trackScroll = (event) => {
    const top = event.currentTarget.getBoundingClientRect().top + 96;
    let current = 0;
    sectionRefs.current.slice(0, shown + 1).forEach((section, index) => {
      if (section && section.getBoundingClientRect().top <= top) current = index;
    });
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 4) current = shown;
    setInView(current);
  };

  const advance = (event) => {
    event.preventDefault();
    if (flow.saving) return;
    const invalid = firstInvalid(shown);
    if (invalid >= 0) {
      const formElement = event.currentTarget;
      sectionRefs.current[invalid]?.scrollIntoView({ block: 'start', behavior: smooth() });
      setInView(invalid);
      requestAnimationFrame(() => formElement.querySelector('[aria-invalid="true"]')?.focus({ preventScroll: true }));
      return;
    }
    if (shown < LAST) setShown(shown + 1);
    else flow.submit();
  };

  return (
    <div className="course-create">
      {backLink}
      <div className="record-view course-create-wizard">
        <form onSubmit={advance} noValidate className="course-create-form" aria-labelledby="course-create-title">
          <div ref={wizardContent} onScroll={trackScroll} className="course-create-content">
            <h1 id="course-create-title" className="record-title">Add a course</h1>
            <div className="record-section">
              <StepNavigation steps={rail} current={STATIONS[inView].key} onSelect={jumpTo} disabled={flow.saving} slidingIndicator />
            </div>
            <div ref={stepBody} onScroll={trackScroll} className="course-create-body space-y-8" role="region" aria-label="Course details" tabIndex={0}>
              {flow.error && <p ref={topRef} role="alert" className="record-error text-sm">{flow.error}</p>}
              {STATIONS.slice(0, shown + 1).map((station, index) => (
                <section
                  key={station.key}
                  ref={(el) => { sectionRefs.current[index] = el; }}
                  aria-labelledby={`course-section-${station.key}`}
                  className={`scroll-mt-2 space-y-4 ${index > 0 ? 'border-t border-rule pt-8 animate-step-in' : ''}`}
                >
                  <h2 id={`course-section-${station.key}`} tabIndex={-1} className="font-serif text-2xl font-semibold leading-tight text-ink focus:outline-none">{station.label}</h2>
                  {sections[index]}
                </section>
              ))}
            </div>
          </div>
          <div className="course-create-actions">
            <div className="course-create-primary-actions">
              <button type="button" className={textLinkClass} onClick={goBack} disabled={flow.saving}>Cancel</button>
              <button type="submit" className={`${primaryButtonClass} course-create-continue`} disabled={flow.saving}>
                {flow.saving ? 'Creating…' : shown < LAST ? 'Continue' : 'Create course'}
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
