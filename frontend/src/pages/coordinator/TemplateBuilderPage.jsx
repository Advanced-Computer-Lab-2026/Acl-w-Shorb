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
import { Save, Send } from 'lucide-react';
import Button from '../../components/ui/OxfordButton';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { controlClass, textLinkClass } from '../../components/ui/oxford';
import {
  Fact, Facts, RecordRow, RecordSheet, ReviewHeader,
} from '../../components/requests/RequestReview';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import { meetingsText, tutorialRange } from '../../components/templates/templateForm';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import {
  TEMPLATE_MAJORS, TEMPLATE_SEMESTERS, TEMPLATE_STATUS, autoTemplateLabel, cohortLabel,
} from '../../constants/templates';
import '../../components/requests/RequestList.css';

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
    <div role="status">
      <p className="font-semibold text-maroon">
        {gaps.length === 1 ? '1 curriculum course has' : `${gaps.length} curriculum courses have`} no timetable for {cohort} yet
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-6 text-ink">
        {gaps.map((g) => <li key={g.course.id}><span className="font-semibold">{g.course.code}</span> {g.course.name}: {g.reason}.</li>)}
      </ul>
      {/* With no published course at all there is nothing to save, so the draft/publish sentence would mislead. */}
      {!noCourses && (
        <p className="mt-1 text-muted">
          {published
            ? `This published template cannot be changed, and no students can be assigned to it, until ${gaps.length === 1 ? 'it is' : 'they are'} added.`
            : `It can be saved as a draft, but not published, until ${gaps.length === 1 ? 'it is' : 'they are'} added.`}
        </p>
      )}
    </div>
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
  if (!needsLecture) lecture = <span className="text-muted">No lectures</span>;
  else if (!lectureOptions.length) lecture = <span className="font-semibold text-maroon">No lecture tagged for this group</span>;
  else if (lectureOptions.length === 1) {
    lecture = <span className="text-ink">{lectureOptions[0].label} · {meetingsText(lectureOptions[0])}</span>;
  } else {
    lecture = (
      <select
        value={value || ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`Lecture for ${course.code}`}
        className={controlClass(!value)}
      >
        <option value="">Choose a lecture</option>
        {lectureOptions.map((l) => <option key={l.id} value={l.id}>{l.label} · {meetingsText(l)}{l.instructor ? ` · ${l.instructor}` : ''}</option>)}
      </select>
    );
  }
  return (
    <tr className="border-b border-rule">
      <td className="px-3 py-3 pl-1 align-top">
        <span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span>
      </td>
      <td className="px-3 py-3 text-right align-top tabular-nums text-ink">{course.creditHours} h</td>
      <td className="px-3 py-3 pr-1 align-top">
        {lecture}
        {chosen?.instructor && lectureOptions.length > 1 && <span className="mt-1 block text-sm text-muted">{chosen.instructor}</span>}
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
  const groupOptions = (data?.studyGroups || []).map((g) => ({
    value: String(g.groupNumber),
    label: `Group ${g.groupNumber} · ${tutorialRange(g.tutorialNumbers)}${g.template ? ' · has a template' : ''}`,
  }));
  const meta = data ? [data.term?.name, `${cohortLabel({ major: data.major, semester: data.semester })}${groupNumber ? ` · Study group ${groupNumber}` : ''}`] : [];

  const header = (
    <div className="space-y-4">
      <ReviewHeader
        backTo={backTo}
        backLabel={editing ? 'Back to template' : 'Back to schedule templates'}
        title={title}
        meta={meta}
        status={template ? { value: template.status, label: template.status === TEMPLATE_STATUS.PUBLISHED ? 'Published' : 'Draft' } : null}
      />
      {/* Creating: which group the template is for, in the same band as the list filters. */}
      {!editing && (
        <div className="list-filters">
          <div className="filter-bar">
            <div className="filter-bar__fields filter-bar__fields filter-bar__fields">
              <SelectField appearance="filter" label="Major" value={major} onChange={(v) => setParam('major', v)} options={TEMPLATE_MAJORS} placeholder="Choose a major" />
              <SelectField
                appearance="filter"
                label="Semester"
                value={semester}
                onChange={(v) => setParam('semester', v)}
                options={TEMPLATE_SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
                placeholder="Choose a semester"
              />
              <SelectField
                appearance="filter"
                label="Study group"
                value={groupNumber ? String(groupNumber) : ''}
                onChange={(v) => setParam('group', v)}
                options={groupOptions}
                placeholder={!data ? 'Choose a major and semester' : groupOptions.length ? 'Choose a study group' : 'No study groups tagged yet'}
                disabled={!groupOptions.length}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
  const line = (text, extra) => <p className="border-y border-rule py-4 text-muted">{text}{extra}</p>;
  const backToList = <Link to={backTo} className={`${textLinkClass} ml-4`}>Back to schedule templates</Link>;

  // ---------- Loading / error / empty ----------
  let content = null;
  if (!editing && !builderKey) {
    content = line('Choose a major and semester. The template\'s courses are the published offerings for them.');
  } else if (builder.loading && !data) {
    content = <p role="status" className="text-muted">Loading courses and study groups…</p>;
  } else if (editing && (builder.status === 404 || builder.status === 400)) {
    content = line('This template was not found. It may have been removed.', <Link to={LIST} className={`${textLinkClass} ml-4`}>Back to schedule templates</Link>);
  } else if (builder.error) {
    content = <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">{errorMessage(builder.error, 'Could not load the courses for this template.')}<button type="button" onClick={builder.retry} className={textLinkClass}>Try again</button></p>;
  } else if (data && !data.courses.length) {
    content = line(`No published courses for ${cohortLabel(data)} in ${data.term?.name}. The Administrator has to publish course offerings for them first.`, backToList);
  } else if (data && !data.studyGroups.length) {
    content = line(`No study groups are tagged for ${cohortLabel(data)} yet. On the Course Offerings page, the Administrator tags each lecture and tutorial slot with its study group.`, backToList);
  } else if (data && !groupNumber) {
    content = line('Choose a study group. Each one has its own lectures and tutorials, and the template gets one timetable per tutorial.');
  } else if (takenBy) {
    content = line(`Study group ${groupNumber} already has a template: `, <Link to={`${LIST}/${takenBy.id}`} className={textLinkClass}>{takenBy.name}</Link>);
  } else if (preview.error) {
    content = <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">{errorMessage(preview.error, 'Could not build this group\'s timetables.')}<button type="button" onClick={preview.retry} className={textLinkClass}>Try again</button></p>;
  } else if (!shown) {
    content = <p role="status" className="text-muted">Building the tutorials&apos; timetables…</p>;
  }

  if (content) {
    return (
      <div className="space-y-6">
        {header}
        {gapsAlert}
        {content}
      </div>
    );
  }

  // ---------- Builder ----------
  return (
    <div className="min-w-0 space-y-8">
      <div className="space-y-4">
        {header}
        {published && <p className="text-muted">This template is published: saving updates the schedule of every student in it, so it must stay complete and clash-free.</p>}
        {data.untaggedSlots > 0 && (
          <p className="text-muted">{data.untaggedSlots} slot{data.untaggedSlots === 1 ? ' of these courses has' : 's of these courses have'} no study group, so no template uses {data.untaggedSlots === 1 ? 'it' : 'them'}.</p>
        )}
        {gapsAlert}
      </div>

      <div className="space-y-4">
        <RecordSheet>
          <RecordRow label="Courses">
            <p className="text-muted">Every student in study group {groupNumber} attends these lectures; tutorials and labs follow their tutorial number.</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-t-2 border-indigo-600 text-[15px]">
                <caption className="sr-only">The group&apos;s courses and their lectures</caption>
                <thead>
                  <tr className="border-b border-[#75818a]">
                    <th scope="col" className="px-3 py-2.5 pl-1 text-left text-sm font-semibold text-indigo-600">Course</th>
                    <th scope="col" className="px-3 py-2.5 text-right text-sm font-semibold text-indigo-600">Hours</th>
                    <th scope="col" className="px-3 py-2.5 pr-1 text-left text-sm font-semibold text-indigo-600">Lecture</th>
                  </tr>
                </thead>
                <tbody>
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
                    <tr key={g.course.id} className="border-b border-rule">
                      <td className="px-3 py-3 pl-1 align-top"><span className="font-semibold text-ink">{g.course.code}</span> <span className="text-ink">{g.course.name}</span></td>
                      <td className="px-3 py-3 text-right align-top text-muted">—</td>
                      <td className="px-3 py-3 pr-1 align-top font-semibold text-maroon">No timetable</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </RecordRow>
          <RecordRow label="Template">
            <Facts>
              <Fact label="Tutorials">{tutorialRange(shown.tutorialNumbers)}</Fact>
              <Fact label="Size"><span className="tabular-nums">{shown.courses.length} {shown.courses.length === 1 ? 'course' : 'courses'} · {totalHours} hours</span></Fact>
            </Facts>
            <div className="max-w-md">
              <TextField
                appearance="filter"
                label="Label (optional)"
                value={label.value}
                onChange={(v) => setLabel((l) => ({ ...l, value: v }))}
                placeholder={autoLabel}
                hint="Leave empty to use the automatic label."
                maxLength={100}
              />
            </div>
          </RecordRow>
        </RecordSheet>

        {/* Issues on the left, saving on the right, on the page background like the request pages' decisions. */}
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <TemplateIssues issues={issues} published={published} okMessage="Every tutorial is complete and clash-free: ready to publish." />
            {gaps.length > 0 && <p className="text-muted">{published ? 'Changes cannot be saved until every curriculum course has a timetable.' : 'Only a draft can be saved until every curriculum course has a timetable.'}</p>}
            {problem && <p role="alert" className="font-semibold text-maroon">{problem.message}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-3">
            {published ? (
              <Button icon={Save} disabled={!canSave} loading={saving === 'save'} loadingText="Saving…" onClick={() => setConfirm('updatePublished')}>Save changes</Button>
            ) : (
              <>
                <Button variant="secondary" icon={Save} disabled={!canSave || Boolean(saving)} loading={saving === 'save'} loadingText="Saving…" onClick={() => save(false)}>
                  {editing ? 'Save draft' : 'Save as draft'}
                </Button>
                <Button icon={Send} disabled={!canPublish || Boolean(saving)} loading={saving === 'publish'} loadingText="Publishing…" onClick={() => setConfirm('publish')}>Save and publish</Button>
              </>
            )}
          </div>
        </div>
      </div>

      <TutorialTimetables tutorials={shown.tutorials} issues={issues} />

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
