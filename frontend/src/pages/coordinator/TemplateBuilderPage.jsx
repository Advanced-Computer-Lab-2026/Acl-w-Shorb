// Req 28: Coordinator creates a standard schedule template for a major, semester and study group.
// Req 29: updates one. The courses come from the term's published offerings for that major and
// semester; the group's lectures and tutorials come from the slots the Administrator tagged with the
// group on the Course Offerings page. Every tutorial gets its own timetable (the group's lectures +
// that tutorial number in every course). The backend builds and checks it; this page previews it,
// lets the coordinator pick a lecture when a group has several, and saves it. A draft may be
// incomplete; a published template must stay complete and clash-free, and its students follow it.
import { useEffect, useState } from 'react';
import {
  Link, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import {
  Save, Send, Loader2, RotateCw, AlertCircle, AlertTriangle, SearchX, Layers, Tag, Users, Info,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert from '../../components/ui/ProblemAlert';
import EmptyState from '../../components/ui/EmptyState';
import Badge from '../../components/ui/Badge';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/FormFields';
import OfferingStatusBadge from '../../components/offerings/OfferingStatusBadge';
import { inputClass } from '../../components/offerings/fieldStyles';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import { meetingsText, tutorialRange } from '../../components/templates/templateForm';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import {
  TEMPLATE_MAJORS, TEMPLATE_SEMESTERS, TEMPLATE_STATUS, autoTemplateLabel, cohortLabel,
} from '../../constants/templates';

const LIST = '/coordinator/templates';

/** Runs `load` whenever `key` changes; returns { data, error, loading, retry }. A null key loads nothing. */
function useLoad(key, load) {
  const [state, setState] = useState({ key: null, data: null, error: null, status: null });
  const [attempt, setAttempt] = useState(0);
  const fullKey = key && `${key}#${attempt}`;

  useEffect(() => {
    if (!fullKey) return undefined;
    let cancelled = false;
    load()
      .then((data) => { if (!cancelled) setState({ key: fullKey, data, error: null, status: null }); })
      .catch((err) => { if (!cancelled) setState({ key: fullKey, data: null, error: err, status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [fullKey]); // eslint-disable-line react-hooks/exhaustive-deps -- fullKey covers everything load() reads

  const ready = Boolean(fullKey) && state.key === fullKey;
  return {
    data: ready ? state.data : null,
    error: ready ? state.error : null,
    status: ready ? state.status : null,
    loading: Boolean(fullKey) && !ready,
    stale: state.data, // the previous result, shown while the next one loads
    retry: () => setAttempt((n) => n + 1),
  };
}

/**
 * Curriculum courses of this major + semester that have no timetable yet (no offering, a draft one, or
 * one not open to the cohort). The template can be saved as a draft, but not published, until they do.
 */
function CatalogueGapsAlert({
  gaps, cohort, published, noCourses,
}) {
  if (!gaps?.length) return null;
  return (
    <Alert variant="warning" icon={AlertTriangle}>
      <p className="font-semibold">
        {gaps.length === 1 ? '1 curriculum course has' : `${gaps.length} curriculum courses have`} no timetable for {cohort} yet
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {gaps.map((g) => <li key={g.course.id}><span className="font-semibold">{g.course.code}</span> {g.course.name}: {g.reason}.</li>)}
      </ul>
      {/* With no published course at all there is nothing to save, so the draft/publish sentence would mislead. */}
      {!noCourses && (
      <p className="mt-2">
        {published
          ? `This published template cannot be changed, and no students can be assigned to it, until ${gaps.length === 1 ? 'it is' : 'they are'} added.`
          : `You can save this template as a draft, but it cannot be published (or get students) until ${gaps.length === 1 ? 'it is' : 'they are'} added.`}
      </p>
      )}
    </Alert>
  );
}

/** One course of the group: its lecture (a choice only when the group has several) and credit hours. */
function CourseLectureRow({
  item, value, disabled, onChange,
}) {
  const { course, lectureOptions, requiredComponents } = item;
  const needsLecture = requiredComponents.includes('lecture');
  const chosen = lectureOptions.find((l) => l.id === value);
  let lecture;
  if (!needsLecture) lecture = <span className="text-gray-500">No lectures</span>;
  else if (!lectureOptions.length) lecture = <span className="font-medium text-amber-700">No lecture tagged for this group</span>;
  else if (lectureOptions.length === 1) {
    lecture = <span className="text-gray-700">{lectureOptions[0].label} · {meetingsText(lectureOptions[0])}</span>;
  } else {
    lecture = (
      <select
        value={value || ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`Lecture for ${course.code}`}
        className={inputClass(!value)}
      >
        <option value="">Choose a lecture</option>
        {lectureOptions.map((l) => <option key={l.id} value={l.id}>{l.label} · {meetingsText(l)}{l.instructor ? ` · ${l.instructor}` : ''}</option>)}
      </select>
    );
  }
  return (
    <tr className="align-top">
      <td className="py-3 pl-5 pr-4">
        <p className="font-semibold text-gray-900">{course.code}</p>
        <p className="text-gray-500">{course.name}</p>
      </td>
      <td className="px-4 py-3 tabular-nums text-gray-700">{course.creditHours}</td>
      <td className="px-4 py-3">
        {lecture}
        {chosen?.instructor && lectureOptions.length > 1 && <p className="mt-1 text-xs text-gray-500">{chosen.instructor}</p>}
      </td>
    </tr>
  );
}

export default function TemplateBuilderPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [from] = useState(() => location.state?.from ?? null);

  // Creating: the term comes from the list page; major, semester and study group are picked here (kept in the URL).
  const termParam = params.get('term') || '';
  const major = TEMPLATE_MAJORS.some((m) => m.value === params.get('major')) ? params.get('major') : '';
  const semester = TEMPLATE_SEMESTERS.map(String).includes(params.get('semester')) ? params.get('semester') : '';
  const groupParam = /^\d+$/.test(params.get('group') || '') ? Number(params.get('group')) : null;
  const setParam = (name, value) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (value) n.set(name, value); else n.delete(name);
    if (name !== 'group') n.delete('group'); // another cohort has other groups
    return n;
  }, { replace: true });

  // 1. The cohort's courses and tagged study groups (editing: plus the template itself).
  const builderKey = editing ? `edit:${id}` : (major && semester && `new:${termParam}:${major}:${semester}`);
  const builder = useLoad(builderKey, () => (editing
    ? scheduleGroupApi.editBuilder(id)
    : scheduleGroupApi.builder({ term: termParam || undefined, major, semester })));
  const data = builder.data;
  const template = data?.template || null;
  const groupNumber = editing ? template?.groupNumber : groupParam;
  const groupInfo = data?.studyGroups.find((g) => g.groupNumber === groupNumber) || null;
  const takenBy = !editing ? groupInfo?.template : null;

  // 2. The coordinator's lecture choices (only matter when a group has several lectures) and label.
  const [lectures, setLectures] = useState({});
  const [label, setLabel] = useState({ key: null, value: '' });
  if (data && label.key !== builderKey) {
    setLabel({
      key: builderKey,
      value: template && template.label !== autoTemplateLabel(template.major, template.semester, template.groupNumber) ? template.label : '',
    });
    setLectures({});
  }

  // 3. The preview: every tutorial's timetable and the issues, recomputed by the backend on each change.
  const lectureKey = JSON.stringify(lectures);
  const previewKey = data && groupNumber && !takenBy ? `${builderKey}:${groupNumber}:${lectureKey}` : null;
  const preview = useLoad(previewKey, () => scheduleGroupApi.preview(editing
    ? { templateId: id, lectures }
    : { term: termParam || undefined, major, semester: Number(semester), groupNumber, lectures }));
  // While a new preview loads (e.g. after choosing a lecture), keep showing this group's last one.
  const shown = preview.data
    || (preview.loading && preview.stale?.groupNumber === groupNumber && preview.stale?.major === (data?.major) ? preview.stale : null);

  const [saving, setSaving] = useState(null); // 'save' | 'publish'
  const [problem, setProblem] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'publish' | 'updatePublished'

  const published = template?.status === TEMPLATE_STATUS.PUBLISHED;
  const gaps = shown?.catalogueGaps ?? data?.catalogueGaps ?? [];
  const gapsAlert = data ? <CatalogueGapsAlert gaps={gaps} cohort={cohortLabel(data)} published={published} noCourses={!data.courses.length} /> : null;
  const issues = shown?.validation?.issues || [];
  const blocking = issues.some((i) => i.blocking);
  const canSave = Boolean(shown) && !preview.loading && !blocking && !(published && issues.length);
  const canPublish = canSave && !issues.length;
  const totalHours = (shown?.courses || []).reduce((sum, c) => sum + (c.course.creditHours || 0), 0);
  const lectureValue = (item) => lectures[item.course.id] ?? item.lecture ?? '';

  const backTo = editing ? `${LIST}/${id}` : `${LIST}${from ?? (termParam ? `?term=${termParam}` : '')}`;
  const back = <BackLink to={backTo} state={editing ? { from } : undefined}>{editing ? 'Back to template' : 'Back to schedule templates'}</BackLink>;
  const autoLabel = groupNumber ? autoTemplateLabel(data?.major ?? major, data?.semester ?? semester, groupNumber) : '';

  const save = async (andPublish) => {
    setConfirm(null);
    setSaving(andPublish ? 'publish' : 'save');
    setProblem(null);
    // Only the lectures that were actually chosen; the backend fills in the rest from the tags.
    const chosenLectures = Object.fromEntries((shown?.courses || []).map((c) => [c.course.id, lectureValue(c)]).filter(([, v]) => v));
    try {
      let saved;
      let message;
      if (editing) {
        saved = await scheduleGroupApi.update(id, { label: label.value.trim(), lectures: chosenLectures });
        message = `${saved.label} was updated.${saved.studentsUpdated ? ` ${saved.studentsUpdated} student schedule${saved.studentsUpdated === 1 ? ' was' : 's were'} updated to match.` : ''}`;
      } else {
        saved = await scheduleGroupApi.create({
          term: termParam || undefined, major, semester: Number(semester), groupNumber, label: label.value.trim(), lectures: chosenLectures,
        });
        message = `${saved.label} was created as a draft.`;
      }
      if (andPublish) {
        try {
          await scheduleGroupApi.publish(saved.id);
          message = `${saved.label} was saved and published. You can now assign students to its tutorials.`;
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
    ? `${data.term?.name} · ${cohortLabel({ major: data.major, semester: data.semester })}${groupNumber ? ` · Study group ${groupNumber}` : ''}`
    : 'Choose the major and semester first; the course list comes from that term\'s published offerings.';
  const groupOptions = (data?.studyGroups || []).map((g) => ({
    value: String(g.groupNumber),
    label: `Group ${g.groupNumber} · ${tutorialRange(g.tutorialNumbers)}${g.template ? ' · has a template' : ''}`,
  }));

  const header = (
    <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        {template && <OfferingStatusBadge status={template.status} />}
        {(builder.loading || preview.loading) && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Loading" />}
      </div>
      <h1 className="mt-1 text-3xl font-bold text-gray-900">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">{subtitle}</p>
      {!editing && (
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <SelectField label="Major" value={major} onChange={(v) => setParam('major', v)} options={TEMPLATE_MAJORS} placeholder="Choose a major" />
          <SelectField
            label="Semester"
            value={semester}
            onChange={(v) => setParam('semester', v)}
            options={TEMPLATE_SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
            placeholder="Choose a semester"
          />
          <SelectField
            label="Study group"
            value={groupNumber ? String(groupNumber) : ''}
            onChange={(v) => setParam('group', v)}
            options={groupOptions}
            placeholder={!data ? 'Choose a major and semester' : groupOptions.length ? 'Choose a study group' : 'No study groups tagged yet'}
            disabled={!groupOptions.length}
          />
        </div>
      )}
    </header>
  );

  // ---------- Loading / error / empty ----------
  let content = null;
  if (!editing && !builderKey) {
    content = <EmptyState icon={Layers} title="Choose a major and semester" description="The template's courses are the published offerings for that major and semester." />;
  } else if (builder.loading && !data) {
    content = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading courses and study groups...</p>;
  } else if (editing && (builder.status === 404 || builder.status === 400)) {
    content = <EmptyState icon={SearchX} title="Template not found" description="It may have been removed." action={<BackLink to={LIST}>Back to schedule templates</BackLink>} />;
  } else if (builder.error) {
    content = (
      <div className="space-y-4">
        <Alert icon={AlertCircle}>{errorMessage(builder.error, 'Could not load the courses for this template.')}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={builder.retry}>Try again</Button>
      </div>
    );
  } else if (data && !data.courses.length) {
    content = (
      <EmptyState
        icon={Layers}
        title={`No published courses for ${cohortLabel(data)} in ${data.term?.name}`}
        description="The Administrator has to publish course offerings for this major and semester first."
        action={<BackLink to={backTo}>Back to schedule templates</BackLink>}
      />
    );
  } else if (data && !data.studyGroups.length) {
    content = (
      <EmptyState
        icon={Layers}
        title={`No study groups are tagged for ${cohortLabel(data)} yet`}
        description="On the Course Offerings page, the Administrator tags each lecture and tutorial slot with the major, semester and study group it is for. Templates are built from those slots."
        action={<BackLink to={backTo}>Back to schedule templates</BackLink>}
      />
    );
  } else if (data && !groupNumber) {
    content = <EmptyState icon={Users} title="Choose a study group" description="Each study group has its own lectures and tutorials. The template gets one timetable per tutorial." />;
  } else if (takenBy) {
    content = (
      <Alert variant="notice" icon={Info}>
        Study group {groupNumber} already has a template: <Link to={`${LIST}/${takenBy.id}`} className="font-semibold underline">{takenBy.name}</Link>. Open it to edit it, or choose another group.
      </Alert>
    );
  } else if (preview.error) {
    content = (
      <div className="space-y-4">
        <Alert icon={AlertCircle}>{errorMessage(preview.error, 'Could not build this group\'s timetables.')}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={preview.retry}>Try again</Button>
      </div>
    );
  } else if (!shown) {
    content = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Building the tutorials&apos; timetables...</p>;
  }

  if (content) {
    return (
      <div className="space-y-6">
        {back}
        {header}
        {gapsAlert}
        {content}
      </div>
    );
  }

  // ---------- Builder ----------
  return (
    <div className="space-y-6">
      {back}
      {header}
      {gapsAlert}
      {published && (
        <Alert variant="notice" icon={Users}>
          This template is published. Saving updates the schedules of every student in it, so it must stay complete and clash-free.
        </Alert>
      )}
      {data.untaggedSlots > 0 && (
        <Alert variant="notice" icon={Info}>
          {data.untaggedSlots} slot{data.untaggedSlots === 1 ? ' of these courses has' : 's of these courses have'} no study group, so no template uses {data.untaggedSlots === 1 ? 'it' : 'them'}.
        </Alert>
      )}
      <ProblemAlert problem={problem} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:col-span-2" aria-labelledby="group-courses">
          <div className="border-b border-gray-100 p-5">
            <h2 id="group-courses" className="font-semibold text-gray-900">Courses and the group&apos;s lectures</h2>
            <p className="mt-1 text-sm text-gray-500">
              Every student in study group {groupNumber} attends these lectures. Tutorials and labs follow the student&apos;s tutorial number.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] divide-y divide-gray-200 text-sm">
              <thead className="whitespace-nowrap bg-indigo-900 text-left text-xs font-medium uppercase tracking-wider text-white">
                <tr>
                  <th scope="col" className="py-3 pl-5 pr-4">Course</th>
                  <th scope="col" className="px-4 py-3">Credit hours</th>
                  <th scope="col" className="px-4 py-3">Lecture</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {shown.courses.map((item) => (
                  <CourseLectureRow
                    key={item.course.id}
                    item={item}
                    value={lectureValue(item)}
                    disabled={Boolean(saving)}
                    onChange={(v) => { setProblem(null); setLectures((l) => ({ ...l, [item.course.id]: v })); }}
                  />
                ))}
                {gaps.map((g) => (
                  <tr key={g.course.id} className="bg-amber-50/60 align-top">
                    <td className="py-3 pl-5 pr-4">
                      <p className="font-semibold text-gray-900">{g.course.code}</p>
                      <p className="text-gray-500">{g.course.name}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-400">—</td>
                    <td className="px-4 py-3"><Badge color="amber" icon={AlertTriangle}>No timetable</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-labelledby="template-details">
            <h2 id="template-details" className="font-semibold text-gray-900">Template details</h2>
            <TextField
              label="Label (optional)"
              icon={Tag}
              value={label.value}
              onChange={(v) => setLabel((l) => ({ ...l, value: v }))}
              placeholder={autoLabel}
              hint="Leave empty to use the automatic label."
              maxLength={100}
            />
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-gray-50 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Tutorials</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{shown.tutorialNumbers.length}</p>
              </div>
              <div className="rounded-xl bg-gray-50 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Courses</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{shown.courses.length}</p>
              </div>
              <div className="rounded-xl bg-gray-50 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Hours</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{totalHours}</p>
              </div>
            </div>
            <p className="text-sm text-gray-500">{tutorialRange(shown.tutorialNumbers)}, from the slots tagged with this group.</p>
          </section>

          <TemplateIssues issues={issues} published={published} okMessage="Every tutorial is complete and clash-free: ready to publish." />

          <div className="flex flex-col gap-3">
            {gaps.length > 0 && (
              <p className="text-sm text-amber-800">
                {published
                  ? 'Changes cannot be saved until every curriculum course has a timetable.'
                  : 'Only a draft can be saved until every curriculum course has a timetable.'}
              </p>
            )}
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

      <TutorialTimetables
        tutorials={shown.tutorials}
        issues={issues}
        description="The week a student in each tutorial will get. Click a class for its details."
      />

      <ConfirmDialog
        open={confirm === 'publish'}
        title={`Publish ${label.value.trim() || autoLabel}?`}
        confirmLabel="Save and publish"
        confirmVariant="primary"
        icon={Send}
        onConfirm={() => save(true)}
        onCancel={() => setConfirm(null)}
      >
        Normal {cohortLabel(data)} students can then be assigned to its tutorials, and get that tutorial&apos;s timetable as their schedule.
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
        Every student in this group gets their tutorial&apos;s new timetable straight away, and their seats move with it.
      </ConfirmDialog>
    </div>
  );
}
