// Req 28: Coordinator creates a standard schedule template for a major, semester and study group.
// Req 29: updates one. The courses come from the term's published offerings for that major and
// semester; the group's lectures and tutorials come from the slots the Administrator tagged with the
// group on the Course Offerings page. Every tutorial gets its own timetable (the group's lectures +
// that tutorial number in every course). The backend builds and checks it; this page previews it,
// lets the coordinator pick a lecture when a group has several, and saves it. A draft may be
// incomplete; a published template must stay complete and clash-free, and its students follow it.
// Laid out like the course catalogue's "Add a course": one card with numbered steps
// (study group -> courses and lectures -> review), Back on the left and Cancel / Continue on the right.
import { useEffect, useRef, useState } from 'react';
import {
  Link, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import { CalendarRange, Save, Send } from 'lucide-react';
import Button from '../../components/ui/OxfordButton';
import BackLink from '../../components/ui/BackLink';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { StepHeading, StepNavigation } from '../../components/ui/StepRail';
import { controlClass, primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { Fact, Facts } from '../../components/requests/RequestReview';
import { StatusText } from '../../components/requests/RequestList';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TemplateCoursesTable, { LectureLines } from '../../components/templates/TemplateCoursesTable';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import { meetingsText, tutorialRange } from '../../components/templates/templateForm';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import { termApi } from '../../api/termApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import {
  TEMPLATE_MAJORS, TEMPLATE_STATUS, autoTemplateLabel, cohortLabel, semestersForSeason,
} from '../../constants/templates';
import '../RecordView.css';
import '../admin/CourseFormPage.css';

const LIST = '/coordinator/templates';
const STEPS = [
  { key: 'group', label: 'Study group' },
  { key: 'courses', label: 'Courses and lectures' },
  { key: 'review', label: 'Review and save' },
];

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
function CatalogueGapsNote({ gaps, cohort, published }) {
  if (!gaps?.length) return null;
  return (
    <div role="status" className="border-l-2 border-maroon bg-red-50/60 px-4 py-3">
      <p className="font-semibold text-maroon">
        {gaps.length === 1 ? '1 curriculum course has' : `${gaps.length} curriculum courses have`} no timetable for {cohort} yet
      </p>
      <p className="mt-1 text-sm text-ink">
        {published
          ? `This published template can't be changed, and no students can be assigned to it, until ${gaps.length === 1 ? 'it has' : 'they have'} one.`
          : `The template can be saved as a draft, but not published, until ${gaps.length === 1 ? 'it has' : 'they have'} one. The Administrator sets this up on the Course Offerings page.`}
      </p>
    </div>
  );
}

/** A step's heading and one line of guidance; unlike StepHeading the line runs the card's full width. */
function StepTitle({ ref, title, children }) {
  return (
    <div className="space-y-1">
      <StepHeading ref={ref} title={title} />
      {children && <p className="text-muted">{children}</p>}
    </div>
  );
}

/** The lecture cell of one course: a choice only when the group has several lectures. */
function LectureChoice({ item, value, disabled, onChange }) {
  const { course, lectureOptions, requiredComponents } = item;
  if (!requiredComponents.includes('lecture')) return <span className="text-muted">No lectures</span>;
  if (!lectureOptions.length) return <span className="font-semibold text-maroon">No lecture tagged for this group</span>;
  if (lectureOptions.length === 1) {
    return <LectureLines section={lectureOptions[0]} />;
  }
  return (
    <select
      value={value || ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label={`Lecture for ${course.code}`}
      className={controlClass(!value)}
    >
      <option value="">Choose a lecture</option>
      {lectureOptions.map((l) => <option key={l.id} value={l.id}>{l.label} · {meetingsText(l)}</option>)}
    </select>
  );
}

export default function TemplateBuilderPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [from] = useState(() => location.state?.from ?? null);
  const [step, setStep] = useState(editing ? 'courses' : 'group');
  const bodyRef = useRef(null);
  const headingRef = useRef(null);

  // Creating: the term comes from the list page; major, semester and study group are picked here (kept in the URL).
  const termParam = params.get('term') || '';
  // The term (the ?term= one, else the current one, as the backend picks) decides which semesters it teaches.
  const [terms, setTerms] = useState([]);
  useEffect(() => {
    if (editing) return undefined;
    let cancelled = false;
    termApi.list().then((list) => { if (!cancelled) setTerms(list); }).catch(() => {}); // without it, every semester is offered
    return () => { cancelled = true; };
  }, [editing]);
  const term = terms.find((t) => t._id === termParam) || terms.find((t) => t.isCurrent) || null;
  const semesterChoices = semestersForSeason(term?.season);
  const semesterOptions = semesterChoices.map((s) => ({ value: String(s), label: `Semester ${s}` }));
  const major = TEMPLATE_MAJORS.some((m) => m.value === params.get('major')) ? params.get('major') : '';
  const semester = semesterChoices.map(String).includes(params.get('semester')) ? params.get('semester') : '';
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
  const [autoPicking, setAutoPicking] = useState(false);
  const [problem, setProblem] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'publish' | 'updatePublished'

  // Each step starts at its top, with focus on its heading (not on the first render: the page just opened).
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const published = template?.status === TEMPLATE_STATUS.PUBLISHED;
  const gaps = shown?.catalogueGaps ?? data?.catalogueGaps ?? [];
  const issues = shown?.validation?.issues || [];
  const blocking = issues.some((i) => i.blocking);
  const canSave = Boolean(shown) && !preview.loading && !blocking && !(published && issues.length);
  const canPublish = canSave && !issues.length;
  const totalHours = (shown?.courses || []).reduce((sum, c) => sum + (c.course.creditHours || 0), 0);
  const lectureValue = (item) => lectures[item.course.id] ?? item.lecture ?? '';
  const cohort = data ? cohortLabel(data) : '';

  // The study group step is done once the group has courses, tutorials and no template yet.
  const groupReady = Boolean(data && groupNumber && !takenBy && data.courses.length && data.studyGroups.length);
  const stepIndex = STEPS.findIndex((s) => s.key === step);
  const rail = STEPS.map((s, index) => ({
    ...s,
    locked: index > 0 && !groupReady,
    done: index < stepIndex,
  }));
  const goTo = (key) => { if (key === 'group' || groupReady) setStep(key); };

  const backTo = editing ? `${LIST}/${id}` : `${LIST}${from ?? (termParam ? `?term=${termParam}` : '')}`;
  const autoLabel = groupNumber ? autoTemplateLabel(data?.major ?? major, data?.semester ?? semester, groupNumber) : '';

  const autoPickLectures = async () => {
    setAutoPicking(true);
    setProblem(null);
    try {
      const res = await scheduleGroupApi.autoCreatePreview(editing
        ? { templateId: id }
        : { term: termParam || undefined, major, semester: Number(semester), groupNumber });
      if (res?.lectures) setLectures(res.lectures);
    } catch (err) {
      setProblem(toProblem(err, 'Could not auto-pick lectures for this study group.'));
    } finally {
      setAutoPicking(false);
    }
  };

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

  // ---------- Messages shared by the steps ----------
  const note = (text, extra) => <p className="text-muted">{text}{extra}</p>;
  const loadError = (err, fallback, retry) => (
    <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
      {errorMessage(err, fallback)}
      <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
    </p>
  );

  // Why the study group step can't continue yet (null once it can).
  let groupStatus = null;
  if (!editing && !builderKey) groupStatus = note('Choose a major and semester. The template\'s courses are the published offerings for them.');
  else if (builder.loading && !data) groupStatus = <p role="status" className="text-muted">Loading courses and study groups…</p>;
  else if (editing && (builder.status === 404 || builder.status === 400)) groupStatus = note('This template was not found. It may have been removed. ', <Link to={LIST} className={textLinkClass}>Back to schedule templates</Link>);
  else if (builder.error) groupStatus = loadError(builder.error, 'Could not load the courses for this template.', builder.retry);
  else if (data && !data.courses.length) groupStatus = note(`No published courses for ${cohort} in ${data.term?.name}. The Administrator has to publish course offerings for them first.`);
  else if (data && !data.studyGroups.length) groupStatus = note(`No study groups are tagged for ${cohort} yet. On the Course Offerings page, the Administrator tags each lecture and tutorial slot with its study group.`);
  else if (data && !groupNumber) groupStatus = note('Choose a study group. Each one has its own lectures and tutorials, and the template gets one timetable per tutorial.');
  else if (takenBy) groupStatus = note(`Study group ${groupNumber} already has a template: `, <Link to={`${LIST}/${takenBy.id}`} className={textLinkClass}>{takenBy.name}</Link>);

  // The courses and review steps need the preview.
  let previewStatus = null;
  if (preview.error) previewStatus = loadError(preview.error, 'Could not build this group\'s timetables.', preview.retry);
  else if (!shown) previewStatus = <p role="status" className="text-muted">Building the tutorials&apos; timetables…</p>;

  // ---------- Steps ----------
  const groupOptions = (data?.studyGroups || []).map((g) => ({
    value: String(g.groupNumber),
    label: `Group ${g.groupNumber} · ${tutorialRange(g.tutorialNumbers)}${g.template ? ' · has a template' : ''}`,
  }));

  let body;
  if (step === 'group') {
    body = (
      <>
        <StepTitle ref={headingRef} title="Study group">
          {editing ? 'A template’s term and study group are fixed once it exists.' : 'Which major, semester and study group this template is for.'}
        </StepTitle>
        {editing ? (
          data && (
            <Facts>
              <Fact label="Term">{data.term?.name}</Fact>
              <Fact label="Taken by">{cohort} · Study group {groupNumber}</Fact>
              <Fact label="Tutorials">{tutorialRange(groupInfo?.tutorialNumbers || template?.tutorialNumbers)}</Fact>
            </Facts>
          )
        ) : (
          <div className="grid gap-5 sm:grid-cols-3">
            <SelectField appearance="portal" label="Major" value={major} onChange={(v) => setParam('major', v)} options={TEMPLATE_MAJORS} placeholder="Choose a major" />
            <SelectField appearance="portal" label="Semester" value={semester} onChange={(v) => setParam('semester', v)} options={semesterOptions} placeholder="Choose a semester" />
            <SelectField
              appearance="portal"
              label="Study group"
              value={groupNumber ? String(groupNumber) : ''}
              onChange={(v) => setParam('group', v)}
              options={groupOptions}
              placeholder={!data ? 'Choose major and semester first' : groupOptions.length ? 'Choose a study group' : 'None tagged yet'}
              disabled={!groupOptions.length}
            />
          </div>
        )}
        {groupStatus}
        {groupReady && !editing && (
          <Facts>
            <Fact label="Term">{data.term?.name}</Fact>
            <Fact label="Tutorials">{tutorialRange(groupInfo?.tutorialNumbers)}</Fact>
            <Fact label="Courses"><span className="tabular-nums">{data.courses.length} published {data.courses.length === 1 ? 'course' : 'courses'}</span></Fact>
          </Facts>
        )}
        {groupReady && data.untaggedSlots > 0 && (
          <p className="text-sm text-muted">{data.untaggedSlots} slot{data.untaggedSlots === 1 ? ' of these courses has' : 's of these courses have'} no study group, so no template uses {data.untaggedSlots === 1 ? 'it' : 'them'}.</p>
        )}
      </>
    );
  } else if (step === 'courses') {
    body = (
      <>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <StepTitle ref={headingRef} title="Courses and lectures">
            Every student in study group {groupNumber} attends these lectures; tutorials and labs follow their tutorial number.
          </StepTitle>
          {shown?.courses?.some((c) => c.lectureOptions.length > 1) && (
            <Button size="sm" variant="secondary" icon={CalendarRange} loading={autoPicking} loadingText="Picking…" disabled={Boolean(saving) || preview.loading} onClick={autoPickLectures}>
              Auto-pick lectures
            </Button>
          )}
        </div>
        {previewStatus || (
          <TemplateCoursesTable
            caption="The group's courses and their lectures"
            rows={shown.courses.map((item) => {
              const value = lectureValue(item);
              const chosen = item.lectureOptions.find((l) => l.id === value) || (item.lectureOptions.length === 1 ? item.lectureOptions[0] : null);
              return {
                course: item.course,
                lecture: (
                  <LectureChoice
                    item={item}
                    value={value}
                    disabled={Boolean(saving)}
                    onChange={(v) => { setProblem(null); setLectures((l) => ({ ...l, [item.course.id]: v })); }}
                  />
                ),
                lecturer: chosen?.instructor,
              };
            })}
            gaps={gaps}
          />
        )}
        <CatalogueGapsNote gaps={gaps} cohort={cohort} published={published} />
      </>
    );
  } else {
    body = (
      <>
        <StepTitle ref={headingRef} title="Review and save">
          {published
            ? 'This template is published: saving updates the schedule of every student in it, so it must stay complete and clash-free.'
            : 'Check each tutorial’s week, then save it as a draft or publish it.'}
        </StepTitle>
        {previewStatus || (
          <>
            <div className="space-y-4">
              <TemplateIssues issues={issues} published={published} okMessage="Every tutorial is complete and clash-free: ready to publish." />
              <CatalogueGapsNote gaps={gaps} cohort={cohort} published={published} />
              {problem && <p role="alert" className="text-maroon">{problem.message}</p>}
            </div>
            {/* The label beside what the template holds, both the height of a field. */}
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                appearance="portal"
                label="Label (optional)"
                value={label.value}
                onChange={(v) => setLabel((l) => ({ ...l, value: v }))}
                placeholder={autoLabel}
                hint="Leave empty to use the automatic label."
                maxLength={100}
              />
              <div>
                <p className="text-sm font-semibold text-ink">Template</p>
                <p className="mt-1.5 flex min-h-11 items-center rounded-sm border border-rule bg-[#f3f4f9] px-3 tabular-nums text-ink">
                  {tutorialRange(shown.tutorialNumbers)} · {shown.courses.length} {shown.courses.length === 1 ? 'course' : 'courses'} · {totalHours} credit hours
                </p>
              </div>
            </div>
            <section aria-labelledby="review-timetables" className="space-y-3 border-t border-rule pt-6">
              <h3 id="review-timetables" className="font-serif text-xl font-semibold text-ink">Timetables</h3>
              <TutorialTimetables tutorials={shown.tutorials} issues={issues} />
            </section>
          </>
        )}
      </>
    );
  }

  // ---------- Footer ----------
  let actions;
  if (step !== 'review') {
    const next = STEPS[stepIndex + 1].key;
    const disabled = step === 'group' ? !groupReady : !shown;
    actions = <button type="button" onClick={() => goTo(next)} disabled={disabled} className={`${primaryButtonClass} course-create-continue`}>Continue</button>;
  } else if (published) {
    actions = <Button icon={Save} disabled={!canSave} loading={saving === 'save'} loadingText="Saving…" onClick={() => setConfirm('updatePublished')}>Save changes</Button>;
  } else {
    actions = (
      <>
        <Button variant="secondary" icon={Save} disabled={!canSave || Boolean(saving)} loading={saving === 'save'} loadingText="Saving…" onClick={() => save(false)}>
          {editing ? 'Save draft' : 'Save as draft'}
        </Button>
        <Button icon={Send} disabled={!canPublish || Boolean(saving)} loading={saving === 'publish'} loadingText="Publishing…" onClick={() => setConfirm('publish')}>Save and publish</Button>
      </>
    );
  }

  const title = editing ? `Edit ${template?.label || 'template'}` : 'New schedule template';
  const meta = data ? [data.term?.name, groupNumber ? `${cohort} · Study group ${groupNumber}` : cohort].filter(Boolean).join(' · ') : null;

  return (
    <div className="course-create">
      <BackLink to={backTo}>{editing ? 'Back to template' : 'Back to schedule templates'}</BackLink>
      <div className="record-view course-create-wizard">
        <div className="course-create-form">
          <div className="course-create-content">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <h1 className="record-title break-words">{title}</h1>
                {meta && <p className="record-muted mt-1">{meta}</p>}
              </div>
              {template && <p className="font-semibold"><span className="sr-only">Status: </span><StatusText status={template.status} label={published ? 'Published' : 'Draft'} /></p>}
            </div>
            <div className="record-section">
              <StepNavigation steps={rail} current={step} onSelect={goTo} disabled={Boolean(saving)} slidingIndicator />
            </div>
            <div ref={bodyRef} className="course-create-body space-y-6" role="region" aria-labelledby="step-heading" tabIndex={0}>
              {body}
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto] items-center gap-2 border-t border-rule pt-4">
            {stepIndex > 0 && (
              <button type="button" onClick={() => setStep(STEPS[stepIndex - 1].key)} disabled={Boolean(saving)} className={`${textLinkClass} justify-self-start`}>Back</button>
            )}
            <div className="col-start-2 flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
              <Link to={backTo} className={textLinkClass}>Cancel</Link>
              {actions}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirm === 'publish'}
        title={`Publish ${label.value.trim() || autoLabel}?`}
        confirmLabel="Save and publish"
        confirmVariant="primary"
        icon={Send}
        onConfirm={() => save(true)}
        onCancel={() => setConfirm(null)}
      >
        Normal {cohort} students can then be assigned to its tutorials, and get that tutorial&apos;s timetable as their schedule.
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
