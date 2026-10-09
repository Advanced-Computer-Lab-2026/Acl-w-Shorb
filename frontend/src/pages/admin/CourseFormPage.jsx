// Reqs 18 and 20: add a course (/admin/courses/new) or edit one (/admin/courses/:id/edit).
// Logic lives in useCourseForm().
import { useEffect, useId, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, BookX, Hash } from 'lucide-react';
import useCourseForm from '../../hooks/useCourseForm';
import Alert from '../../components/ui/Alert';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { SelectField, TextField } from '../../components/ui/FormFields';
import PlacementsEditor from '../../components/courses/PlacementsEditor';
import PrerequisitePicker from '../../components/courses/PrerequisitePicker';
import {
  COURSE_TYPE_LABELS, DISCIPLINE_LABELS, FACULTY_LABELS, SEASON_LABELS, toOptions,
} from '../../constants/courses';

function Section({ title, children }) {
  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-5">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

function FieldError({ message }) {
  if (!message) return null;
  return <p role="alert" className="text-sm text-red-600">{message}</p>;
}

function CourseForm({ id }) {
  const navigate = useNavigate();
  const location = useLocation();
  const descriptionId = useId();
  const topRef = useRef(null);
  const catalogueSearch = location.state?.catalogueSearch || '';

  // replace: the form leaves the history once saved, so the browser's Back doesn't reopen it.
  const flow = useCourseForm(id, {
    onSaved: ({ id: savedId, message }) => navigate(`/admin/courses/${savedId}`, { replace: true, state: { catalogueSearch, notice: message } }),
  });
  const { form, errors } = flow;

  // Bring the message at the top into view when saving fails.
  useEffect(() => {
    if (flow.error) topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [flow.error]);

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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        flow.submit();
      }}
      noValidate
      className="space-y-6"
    >
      {backLink}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">{flow.isEdit ? `Edit ${flow.originalCode}` : 'Add a course'}</h1>
        <p className="text-gray-500 mt-2">
          {flow.isEdit ? 'Change what you need, then save.' : 'Add a course to the MET and DMET course catalogue.'}
        </p>
      </div>
      <div ref={topRef}>
        <Alert>{flow.error}</Alert>
      </div>

      <Section title="Basic information">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Course code" icon={Hash} value={form.code} onChange={(v) => flow.setField('code', v)} error={errors.code} placeholder="CSEN 301" />
          <TextField label="Course name" icon={BookOpen} value={form.name} onChange={(v) => flow.setField('name', v)} error={errors.name} placeholder="Data Structures and Algorithms" />
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <SelectField label="Course type" value={form.courseType} onChange={(v) => flow.setField('courseType', v)} options={toOptions(COURSE_TYPE_LABELS)} />
          <SelectField label="Discipline" value={form.discipline} onChange={(v) => flow.setField('discipline', v)} options={toOptions(DISCIPLINE_LABELS)} />
          <SelectField label="Faculty" value={form.faculty} onChange={(v) => flow.setField('faculty', v)} options={toOptions(FACULTY_LABELS)} />
        </div>
      </Section>

      <Section title="Hours">
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 sm:items-end">
          <TextField label="Lecture hours" type="number" min="0" step="1" inputMode="numeric" value={form.lecture} onChange={(v) => flow.setHours('lecture', v)} />
          <TextField label="Tutorial hours" type="number" min="0" step="1" inputMode="numeric" value={form.tutorial} onChange={(v) => flow.setHours('tutorial', v)} />
          <TextField label="Lab hours" type="number" min="0" step="1" inputMode="numeric" value={form.lab} onChange={(v) => flow.setHours('lab', v)} />
          <div className="rounded-xl bg-indigo-600 p-4 text-center text-white" aria-live="polite">
            <p className="text-2xl font-bold">{flow.totalHours}</p>
            <p className="mt-1 text-xs font-medium text-indigo-100">Credit hours</p>
          </div>
        </div>
        <p className="text-sm text-gray-500">Credit hours = lecture + tutorial + lab. 2 hours = 1 weekly session.</p>
        <FieldError message={errors.hours} />
      </Section>

      <Section title="Where and when it is taught">
        <PlacementsEditor
          placements={form.placements}
          error={errors.placements}
          onChange={flow.updatePlacement}
          onAdd={flow.addPlacement}
          onRemove={flow.removePlacement}
        />
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-gray-700">Offered in</legend>
          <div className="flex flex-wrap gap-5">
            {Object.entries(SEASON_LABELS).map(([value, label]) => (
              <label key={value} className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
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
      </Section>

      <Section title="Prerequisites and description">
        <Alert variant="warning">{flow.optionsError}</Alert>
        <PrerequisitePicker
          selected={form.prerequisites}
          options={flow.prerequisiteOptions}
          error={errors.prerequisites}
          onAdd={flow.addPrerequisite}
          onRemove={flow.removePrerequisite}
        />
        <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.isBachelorProject}
            onChange={(e) => flow.setField('isBachelorProject', e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          This is the bachelor project
        </label>
        <div className="space-y-2">
          <label htmlFor={descriptionId} className="text-sm font-semibold text-gray-700 block">
            Description <span className="font-normal text-gray-500">(optional)</span>
          </label>
          <textarea
            id={descriptionId}
            rows={4}
            value={form.description}
            onChange={(e) => flow.setField('description', e.target.value)}
            placeholder="What the course covers"
            className="block w-full px-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
          />
        </div>
      </Section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={goBack} disabled={flow.saving}>Cancel</Button>
        <Button type="submit" loading={flow.saving} loadingText="Saving...">
          {flow.isEdit ? 'Save changes' : 'Add course'}
        </Button>
      </div>
    </form>
  );
}

// key gives each course (and "new") a fresh form, so values never carry over between them.
export default function CourseFormPage() {
  const { id } = useParams();
  return <CourseForm key={id || 'new'} id={id} />;
}
