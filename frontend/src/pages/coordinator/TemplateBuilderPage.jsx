// Req 28: Coordinator creates a standard schedule template for a major, semester and study group.
// Req 29: updates one. The course list comes from the term's published offerings for that major and
// semester; the coordinator picks a lecture, tutorial and lab for each course. A draft may be
// incomplete; a published template must stay complete and clash-free, and its students follow it.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Save, Send, Loader2, RotateCw, AlertCircle, SearchX, Layers, Hash, Tag, Users,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert from '../../components/ui/ProblemAlert';
import EmptyState from '../../components/ui/EmptyState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/FormFields';
import OfferingStatusBadge from '../../components/offerings/OfferingStatusBadge';
import ScheduleGrid from '../../components/ScheduleGrid';
import CourseSectionsCard from '../../components/templates/CourseSectionsCard';
import TemplateIssues from '../../components/templates/TemplateIssues';
import {
  emptySelection, selectionFromTemplate, chosenSections, toEntries, missingPicks, findClashes, toGridEvents,
} from '../../components/templates/templateForm';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import {
  TEMPLATE_MAJORS, TEMPLATE_SEMESTERS, TEMPLATE_STATUS, autoTemplateLabel, cohortLabel,
} from '../../constants/templates';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';

const LIST = '/coordinator/templates';

/** Loads the builder: by template id when editing, by term + major + semester when creating. */
function useBuilder(id, cohort) {
  const [state, setState] = useState({ key: null, data: null, error: null, notFound: false });
  const [attempt, setAttempt] = useState(0);
  const key = id ? `edit:${id}#${attempt}` : cohort && `new:${cohort.term}:${cohort.major}:${cohort.semester}#${attempt}`;

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    (id ? scheduleGroupApi.editBuilder(id) : scheduleGroupApi.builder(cohort))
      .then((data) => { if (!cancelled) setState({ key, data, error: null, notFound: false }); })
      .catch((err) => {
        if (cancelled) return;
        const status = err.response?.status;
        setState({ key, data: null, error: errorMessage(err, 'Could not load the courses for this template.'), notFound: Boolean(id) && (status === 404 || status === 400) });
      });
    return () => { cancelled = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key already covers id and cohort

  return {
    ...state, loading: Boolean(key) && state.key !== key, retry: () => setAttempt((n) => n + 1), ready: state.key === key,
  };
}

export default function TemplateBuilderPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [from] = useState(() => location.state?.from ?? null);

  // Creating: the term comes from the list page; major and semester are picked here (and kept in the URL).
  const termParam = params.get('term') || '';
  const major = TEMPLATE_MAJORS.some((m) => m.value === params.get('major')) ? params.get('major') : '';
  const semester = TEMPLATE_SEMESTERS.map(String).includes(params.get('semester')) ? params.get('semester') : '';
  const cohort = !editing && major && semester ? { term: termParam || undefined, major, semester } : null;

  const builder = useBuilder(id, cohort);
  const data = builder.ready ? builder.data : null;
  const template = data?.template || null;
  const courses = useMemo(() => data?.courses ?? [], [data]);

  // The form starts from the loaded builder (or saved template) and resets when another one loads.
  const [form, setForm] = useState({ key: null });
  if (data && form.key !== builder.key) {
    setForm({
      key: builder.key,
      selection: template ? selectionFromTemplate(courses, template) : emptySelection(courses),
      groupNumber: String(template?.groupNumber ?? data.suggestedGroupNumber ?? 1),
      label: template && template.label !== autoTemplateLabel(template.major, template.semester, template.groupNumber) ? template.label : '',
    });
  }
  const selection = form.key === builder.key ? form.selection : null;

  const [saving, setSaving] = useState(null); // 'save' | 'publish'
  const [problem, setProblem] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'publish' | 'updatePublished'

  const chosen = useMemo(() => (selection ? chosenSections(courses, selection) : []), [courses, selection]);
  const clashes = useMemo(() => findClashes(chosen), [chosen]);
  const missing = useMemo(() => (selection ? missingPicks(courses, selection) : []), [courses, selection]);
  const clashIds = useMemo(() => new Set(clashes.flatMap((c) => c.sectionIds)), [clashes]);
  const events = useMemo(() => toGridEvents(chosen), [chosen]);

  const published = template?.status === TEMPLATE_STATUS.PUBLISHED;
  const groupNumberError = form.groupNumber !== undefined && (!/^\d+$/.test(form.groupNumber.trim()) || Number(form.groupNumber) < 1)
    ? 'Enter a whole number of 1 or more' : null;
  const completeCourses = courses.filter(({ course, requiredComponents }) => requiredComponents.every((t) => selection?.[course.id]?.[t])).length;
  const totalHours = courses.reduce((sum, { course }) => sum + (course.creditHours || 0), 0);

  // Issues shown while choosing: the same wording the backend uses.
  const issues = [
    ...clashes.map((c) => ({ message: c.message, blocking: true })),
    ...missing.map(({ course, type }) => ({ message: `${course.code}: choose a ${SLOT_TYPE_LABELS[type].toLowerCase()}`, blocking: false })),
  ];
  const canSave = !clashes.length && !groupNumberError && !(published && missing.length);
  const canPublish = canSave && !missing.length;

  const backTo = editing ? `${LIST}/${id}` : `${LIST}${from ?? (termParam ? `?term=${termParam}` : '')}`;
  const back = <BackLink to={backTo} state={editing ? { from } : undefined}>{editing ? 'Back to template' : 'Back to schedule templates'}</BackLink>;

  const setPick = (courseId, type, sectionId) => {
    setProblem(null);
    setForm((f) => ({ ...f, selection: { ...f.selection, [courseId]: { ...f.selection[courseId], [type]: sectionId } } }));
  };

  const save = async (andPublish) => {
    setConfirm(null);
    setSaving(andPublish ? 'publish' : 'save');
    setProblem(null);
    const body = { groupNumber: form.groupNumber.trim(), label: form.label.trim(), entries: toEntries(courses, selection) };
    try {
      let saved;
      let message;
      if (editing) {
        saved = await scheduleGroupApi.update(id, body);
        message = `${saved.label} was updated.${saved.studentsUpdated ? ` ${saved.studentsUpdated} student schedule${saved.studentsUpdated === 1 ? ' was' : 's were'} updated to match.` : ''}`;
      } else {
        saved = await scheduleGroupApi.create({ ...body, term: termParam || undefined, major, semester: Number(semester) });
        message = `${saved.label} was created as a draft.`;
      }
      if (andPublish) {
        try {
          await scheduleGroupApi.publish(saved.id);
          message = `${saved.label} was saved and published. You can now assign students to it.`;
        } catch (err) {
          // Saved, but not published: open the template so the reason is shown next to it.
          navigate(`${LIST}/${saved.id}`, { state: { flash: message, problem: toProblem(err, 'The template was saved but could not be published.'), from } });
          return;
        }
      }
      navigate(`${LIST}/${saved.id}`, { state: { flash: message, from } });
    } catch (err) {
      setProblem(toProblem(err, 'Could not save the template.'));
      setSaving(null);
    }
  };

  // ---------- Header (always shown) ----------
  const title = editing ? `Edit ${template?.label || 'template'}` : 'New schedule template';
  const subtitle = data
    ? `${data.term?.name} · ${cohortLabel({ major: data.major, semester: data.semester })}`
    : 'Choose the major and semester first; the course list comes from that term\'s published offerings.';

  const header = (
    <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        {template && <OfferingStatusBadge status={template.status} />}
        {builder.loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Loading" />}
      </div>
      <h1 className="mt-1 text-3xl font-bold text-gray-900">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">{subtitle}</p>
      {!editing && (
        <div className="mt-5 grid max-w-xl gap-4 sm:grid-cols-2">
          <SelectField
            label="Major"
            value={major}
            onChange={(v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set('major', v); else n.delete('major'); return n; }, { replace: true })}
            options={TEMPLATE_MAJORS}
            placeholder="Choose a major"
          />
          <SelectField
            label="Semester"
            value={semester}
            onChange={(v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set('semester', v); else n.delete('semester'); return n; }, { replace: true })}
            options={TEMPLATE_SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
            placeholder="Choose a semester"
          />
        </div>
      )}
    </header>
  );

  // ---------- Loading / error / empty ----------
  let content = null;
  if (!editing && !cohort) {
    content = <EmptyState icon={Layers} title="Choose a major and semester" description="The template's courses are the published offerings for that major and semester." />;
  } else if (builder.loading && !data) {
    content = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading courses and slots...</p>;
  } else if (builder.notFound) {
    content = <EmptyState icon={SearchX} title="Template not found" description="It may have been removed." action={<BackLink to={LIST}>Back to schedule templates</BackLink>} />;
  } else if (builder.error) {
    content = (
      <div className="space-y-4">
        <Alert icon={AlertCircle}>{builder.error}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={builder.retry}>Try again</Button>
      </div>
    );
  } else if (data && !courses.length) {
    content = (
      <EmptyState
        icon={Layers}
        title={`No published courses for ${cohortLabel(data)} in ${data.term?.name}`}
        description="The Administrator has to publish course offerings for this major and semester first."
        action={<BackLink to={backTo}>Back to schedule templates</BackLink>}
      />
    );
  }

  if (content || !selection) {
    return (
      <div className="space-y-6">
        {back}
        {header}
        {content}
      </div>
    );
  }

  // ---------- Builder ----------
  return (
    <div className="space-y-6">
      {back}
      {header}
      {published && (
        <Alert variant="notice" icon={Users}>
          This template is published. Saving changes updates the schedules of every student in it, so it must stay complete and clash-free.
        </Alert>
      )}
      <ProblemAlert problem={problem} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {courses.map((item) => (
            <CourseSectionsCard
              key={item.course.id}
              item={item}
              value={selection[item.course.id]}
              clashIds={clashIds}
              disabled={Boolean(saving)}
              onChange={(type, sectionId) => setPick(item.course.id, type, sectionId)}
            />
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-labelledby="template-details">
            <h2 id="template-details" className="font-semibold text-gray-900">Template details</h2>
            <TextField
              label="Study group number"
              icon={Hash}
              inputMode="numeric"
              value={form.groupNumber}
              onChange={(v) => setForm((f) => ({ ...f, groupNumber: v }))}
              error={groupNumberError}
              hint={editing ? undefined : 'The next free number is filled in.'}
            />
            <TextField
              label="Label (optional)"
              icon={Tag}
              value={form.label}
              onChange={(v) => setForm((f) => ({ ...f, label: v }))}
              placeholder={autoTemplateLabel(data.major, data.semester, form.groupNumber || '?')}
              hint="Leave empty to use the automatic label."
              maxLength={100}
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Courses ready</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{completeCourses}/{courses.length}</p>
              </div>
              <div className="rounded-xl bg-gray-50 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Credit hours</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{totalHours}</p>
              </div>
            </div>
          </section>

          <TemplateIssues issues={issues} published={published} okMessage="Complete and clash-free: ready to publish." />

          <div className="flex flex-col gap-3">
            {published ? (
              <Button icon={Save} disabled={!canSave} loading={saving === 'save'} loadingText="Saving..." onClick={() => setConfirm('updatePublished')} fullWidth>
                Save changes
              </Button>
            ) : (
              <>
                <Button icon={Send} disabled={!canPublish || Boolean(saving)} loading={saving === 'publish'} loadingText="Publishing..." onClick={() => setConfirm('publish')} fullWidth>
                  Save and publish
                </Button>
                <Button variant="secondary" icon={Save} disabled={!canSave || Boolean(saving)} loading={saving === 'save'} loadingText="Saving..." onClick={() => save(false)} fullWidth>
                  {editing ? 'Save draft' : 'Save as draft'}
                </Button>
              </>
            )}
          </div>
        </aside>
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" aria-labelledby="template-preview">
        <h2 id="template-preview" className="font-semibold text-gray-900">Weekly preview</h2>
        <p className="mb-4 mt-1 text-sm text-gray-500">The week students in this group will get. Click a class for its details.</p>
        {events.length ? <ScheduleGrid events={events} /> : <p className="py-8 text-center text-sm text-gray-400">Choose sections above to see the week.</p>}
      </section>

      <ConfirmDialog
        open={confirm === 'publish'}
        title={`Publish ${form.label.trim() || autoTemplateLabel(data.major, data.semester, form.groupNumber)}?`}
        confirmLabel="Save and publish"
        confirmVariant="primary"
        icon={Send}
        onConfirm={() => save(true)}
        onCancel={() => setConfirm(null)}
      >
        Normal {cohortLabel(data)} students can then be assigned to it, and get its timetable as their schedule.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'updatePublished'}
        title={`Update ${template?.label}?`}
        confirmLabel="Save changes"
        confirmVariant="primary"
        icon={Save}
        onConfirm={() => save(false)}
        onCancel={() => setConfirm(null)}
      >
        Every student in this group gets the new timetable straight away, and their seats move with it.
      </ConfirmDialog>
    </div>
  );
}
