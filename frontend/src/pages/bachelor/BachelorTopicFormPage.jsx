// Sprint 3 B2 (Bachleor.md): /bachelor/cycles/:id/topics/new adds a topic (saved as a draft or published at once);
// /bachelor/topics/:id/edit changes one. Coordinator and Administrator.
// Fields the cycle's stage locks are shown disabled with the reason (the backend sends what is editable).
// Laid out like "Edit term": back link, title, one record sheet of fields, then the buttons.
import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ReviewHeader, ReviewLoading, ReviewUnavailable, RecordRow, RecordSheet } from '../../components/requests/RequestReview';
import { ProblemText } from '../../components/ui/ProblemAlert';
import { SelectField, TextField } from '../../components/ui/FormFields';
import Alert from '../../components/ui/Alert';
import RecommendedCoursesPicker from '../../components/bachelor/RecommendedCoursesPicker';
import { controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { LOCATION_OPTIONS, TYPE_OPTIONS, cyclePath, topicPath } from '../../constants/bachelor';
import errorMessage, { toProblem } from '../../utils/errorMessage';

const EMPTY = {
  title: '', description: '', majors: [], supervisorId: '', coSupervisorId: '', capacity: '1', type: '', location: 'guc_cairo', partner: '', skills: '', recommendedCourseIds: [],
};
// Form field -> topic field name used by the backend's permissions and errors.
const FIELD_OF = { supervisorId: 'supervisor', coSupervisorId: 'coSupervisor', recommendedCourseIds: 'recommendedCourses' };
const topicField = (name) => FIELD_OF[name] || name;
const FORM_FIELDS = Object.keys(EMPTY);

const fromTopic = (t) => ({
  title: t.title,
  description: t.description,
  majors: [...t.majors],
  supervisorId: t.supervisor ? String(t.supervisor.id) : '',
  coSupervisorId: t.coSupervisor ? String(t.coSupervisor.id) : '',
  capacity: String(t.capacity),
  type: t.type,
  location: t.location,
  partner: t.partner || '',
  skills: t.skills.join(', '),
  recommendedCourseIds: t.recommendedCourses.map((c) => String(c.id)),
});

const skillList = (text) => [...new Set(text.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean))];
const needsPartner = (v) => v.type === 'industry' || v.location === 'company';

/** Same rules as the backend (bachelorRules.topicFieldProblems), so most mistakes show before saving. */
function validate(v, limits) {
  const e = {};
  const title = v.title.trim();
  if (title.length < limits.TITLE_MIN || title.length > limits.TITLE_MAX) e.title = `Enter ${limits.TITLE_MIN}–${limits.TITLE_MAX} characters`;
  const description = v.description.trim();
  if (description.length < limits.DESCRIPTION_MIN) e.description = `Write at least ${limits.DESCRIPTION_MIN} characters so students know what the topic is about`;
  if (description.length > limits.DESCRIPTION_MAX) e.description = `Keep it to ${limits.DESCRIPTION_MAX} characters`;
  if (!v.majors.length) e.majors = 'Choose at least one major';
  if (!v.supervisorId) e.supervisorId = 'Choose the supervising doctor';
  if (!/^\d+$/.test(v.capacity) || Number(v.capacity) < 1 || Number(v.capacity) > limits.MAX_CAPACITY) e.capacity = `Enter a whole number from 1 to ${limits.MAX_CAPACITY}`;
  if (!v.type) e.type = 'Choose a type';
  if (needsPartner(v) && !v.partner.trim()) e.partner = 'Name the partner company';
  const skills = skillList(v.skills);
  if (skills.length > limits.MAX_SKILLS) e.skills = `At most ${limits.MAX_SKILLS} skills`;
  else if (skills.some((s) => s.length > limits.SKILL_MAX)) e.skills = `Each skill must be ${limits.SKILL_MAX} characters or fewer`;
  return e;
}

const toBody = (v) => ({
  title: v.title.trim(),
  description: v.description.trim(),
  majors: v.majors,
  supervisorId: v.supervisorId,
  coSupervisorId: v.coSupervisorId || null,
  capacity: Number(v.capacity),
  type: v.type,
  location: v.location,
  partner: v.partner.trim(),
  skills: skillList(v.skills),
  recommendedCourseIds: v.recommendedCourseIds,
});

// mode="new": the route's :id is the cycle; mode="edit": it is the topic.
export default function BachelorTopicFormPage({ mode }) {
  const { id } = useParams();
  const editing = mode === 'edit';
  const topicId = editing ? id : null;
  const cycleIdParam = editing ? null : id;
  const navigate = useNavigate();
  const descriptionId = useId();

  const [load, setLoad] = useState({ loading: true, error: '', options: null, topic: null, cycle: null });
  const [attempt, setAttempt] = useState(0);
  const [values, setValues] = useState(EMPTY);
  const [initial, setInitial] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [options, topic, cycle] = await Promise.all([
          bachelorApi.options(),
          editing ? bachelorApi.getTopic(topicId) : null,
          editing ? null : bachelorApi.getCycle(cycleIdParam),
        ]);
        if (cancelled) return;
        if (topic) { const v = fromTopic(topic); setValues(v); setInitial(v); }
        setLoad({ loading: false, error: '', options, topic, cycle: topic ? topic.cycle : cycle });
      } catch (err) {
        if (!cancelled) setLoad({ loading: false, error: errorMessage(err, 'Could not load the form.'), options: null, topic: null, cycle: null, notFound: err.response?.status === 404 });
      }
    })();
    return () => { cancelled = true; };
  }, [editing, topicId, cycleIdParam, attempt]);

  const backTo = editing ? topicPath(topicId) : cyclePath(cycleIdParam);
  const backLabel = editing ? 'Back to the topic' : 'Back to the cycle';
  if (load.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} /><ReviewLoading label="Loading…" /></>;
  if (load.error) {
    return <ReviewUnavailable backTo={editing ? '/bachelor/cycles' : backTo} backLabel={editing ? 'Back to bachelor cycles' : backLabel} title={load.notFound ? 'Not found' : 'Could not load the form'} message={load.notFound ? 'The link may be wrong.' : load.error} onRetry={load.notFound ? undefined : () => { setLoad((l) => ({ ...l, loading: true })); setAttempt((n) => n + 1); }} />;
  }
  const { options, topic, cycle } = load;
  if (!editing && !cycle.permissions.canAddTopics) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Topics can't be added" message="This cycle has been released." />;
  }
  if (editing && !topic.permissions.editable.length) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="This topic can't be edited" message={topic.status === 'withdrawn' ? 'It has been withdrawn. Restore it first.' : 'Nothing about it can change at this stage.'} />;
  }

  const limits = options.limits;
  const editable = (name) => !editing || topic.permissions.editable.includes(topicField(name));
  const lockedHint = (name) => {
    if (editable(name)) return null;
    if (topic.source === 'proposal' && ['majors', 'capacity'].includes(name)) return 'Fixed: this topic is reserved for the student who proposed it.';
    return 'Locked after the ranking deadline: students chose their rankings by it.';
  };
  const capacityHint = editing && topic.permissions.capacity === 'raise'
    ? `Can only be raised (now ${topic.capacity}).`
    : editing && topic.permissions.capacity === 'not_below_assigned' ? `Can't go below the ${topic.assignedCount} assigned.` : `How many students can take it (1–${limits.MAX_CAPACITY}).`;
  const set = (name) => (value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const toggleMajor = (major) => set('majors')(values.majors.includes(major) ? values.majors.filter((m) => m !== major) : [...values.majors, major].sort());

  // The current supervisor stays choosable even if no longer active (so the select shows it).
  const doctorOptions = options.doctors.map((d) => ({ value: String(d.id), label: `${d.fullName}${d.department ? ` (${d.department})` : ''}` }));
  if (topic?.supervisor && !doctorOptions.some((o) => o.value === String(topic.supervisor.id))) {
    doctorOptions.unshift({ value: String(topic.supervisor.id), label: `${topic.supervisor.fullName} (no longer active)` });
  }
  const taOptions = options.tas.map((t) => ({ value: String(t.id), label: `${t.fullName}${t.department ? ` (${t.department})` : ''}` }));
  if (topic?.coSupervisor && !taOptions.some((o) => o.value === String(topic.coSupervisor.id))) {
    taOptions.unshift({ value: String(topic.coSupervisor.id), label: `${topic.coSupervisor.fullName} (no longer active)` });
  }

  const submit = async (status) => {
    if (saving) return;
    const found = validate(values, limits);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    let body = toBody(values);
    if (editing) {
      const changed = Object.keys(values).filter((k) => JSON.stringify(values[k]) !== JSON.stringify(initial[k]));
      body = Object.fromEntries(Object.entries(body).filter(([k]) => changed.includes(k)));
      if (!Object.keys(body).length) { navigate(backTo); return; }
    } else body.status = status;
    setSaving(status || 'save');
    try {
      const result = editing ? await bachelorApi.updateTopic(topicId, body) : await bachelorApi.createTopic(cycle.id, body);
      navigate(topicPath(result.topic.id), { replace: true, state: { flash: result.message } });
    } catch (err) {
      const details = err.response?.data?.details;
      if (Array.isArray(details)) {
        const formName = (field) => Object.keys(FIELD_OF).find((k) => FIELD_OF[k] === field) || field;
        setErrors(Object.fromEntries(details.filter((d) => d.field).map((d) => [formName(d.field), d.message])));
      }
      setProblem(toProblem(err, 'Could not save the topic.'));
      setSaving('');
    }
  };

  const descriptionLength = values.description.trim().length;
  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        title={editing ? `Edit "${topic.title}"` : 'New bachelor topic'}
        meta={[`${cycle.term.name} cycle`, !editing && 'Save it as a draft to finish later, or publish it to students now']}
      />
      {editing && FORM_FIELDS.some((name) => !editable(name)) && (
        <Alert variant="warning">Some fields are locked at this stage of the cycle; they are shown greyed out with the reason.</Alert>
      )}
      <form onSubmit={(e) => { e.preventDefault(); submit(editing ? null : 'draft'); }} noValidate className="space-y-6">
        {problem && <div role="alert" className="text-maroon"><ProblemText problem={problem} /></div>}
        <RecordSheet alignTop>
          <RecordRow label="Topic">
            <div className="max-w-3xl space-y-4">
              <TextField appearance="portal" label="Title" value={values.title} onChange={set('title')} error={errors.title} hint={lockedHint('title')} disabled={!editable('title')} maxLength={limits.TITLE_MAX} />
              <div className="space-y-1">
                <label htmlFor={descriptionId} className={fieldLabelClass}>Description</label>
                <textarea
                  id={descriptionId}
                  rows={6}
                  value={values.description}
                  onChange={(e) => set('description')(e.target.value)}
                  disabled={!editable('description')}
                  maxLength={limits.DESCRIPTION_MAX}
                  aria-invalid={Boolean(errors.description)}
                  aria-describedby={`${descriptionId}-hint`}
                  className={`${controlClass(Boolean(errors.description))} resize-y py-2.5 leading-6`}
                />
                <p id={`${descriptionId}-hint`} className={`text-sm ${errors.description ? 'text-maroon' : 'text-muted'}`}>
                  {errors.description || `What the student will do and learn. ${descriptionLength}/${limits.DESCRIPTION_MAX} characters, at least ${limits.DESCRIPTION_MIN}.`}
                </p>
              </div>
            </div>
          </RecordRow>
          <RecordRow label="Who can take it">
            <div className="max-w-3xl space-y-4">
              <fieldset className="space-y-1" disabled={!editable('majors')} aria-describedby="majors-message">
                <legend className={fieldLabelClass}>Majors</legend>
                <div className="flex flex-wrap gap-5">
                  {options.majors.map((major) => (
                    <label key={major} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-ink">
                      <input type="checkbox" checked={values.majors.includes(major)} onChange={() => toggleMajor(major)} className="ml-1 h-4 w-4 shrink-0 accent-[#121752]" />
                      {major}
                    </label>
                  ))}
                </div>
                <p id="majors-message" className={`text-sm ${errors.majors ? 'text-maroon' : 'text-muted'}`}>{errors.majors || lockedHint('majors') || 'Only students of these majors see and rank it.'}</p>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField appearance="portal" type="number" inputMode="numeric" min={1} max={limits.MAX_CAPACITY} label="Capacity" value={values.capacity} onChange={set('capacity')} error={errors.capacity} hint={lockedHint('capacity') || capacityHint} disabled={!editable('capacity')} />
              </div>
            </div>
          </RecordRow>
          <RecordRow label="Supervision">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <SelectField appearance="portal" label="Supervisor (doctor)" value={values.supervisorId} onChange={set('supervisorId')} options={doctorOptions} placeholder="Choose a doctor" error={errors.supervisorId} hint={lockedHint('supervisorId')} disabled={!editable('supervisorId')} />
              <SelectField appearance="portal" label="Co-supervisor (TA, optional)" value={values.coSupervisorId} onChange={set('coSupervisorId')} options={taOptions} placeholder="None" error={errors.coSupervisorId} hint={lockedHint('coSupervisorId')} disabled={!editable('coSupervisorId')} />
            </div>
          </RecordRow>
          <RecordRow label="Kind">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <SelectField appearance="portal" label="Type" value={values.type} onChange={set('type')} options={TYPE_OPTIONS} placeholder="Choose a type" error={errors.type} hint={lockedHint('type')} disabled={!editable('type')} />
              <SelectField appearance="portal" label="Location" value={values.location} onChange={set('location')} options={LOCATION_OPTIONS} error={errors.location} hint={lockedHint('location')} disabled={!editable('location')} />
              <TextField
                appearance="portal"
                label={needsPartner(values) ? 'Partner company' : 'Partner company (optional)'}
                value={values.partner}
                onChange={set('partner')}
                error={errors.partner}
                hint={lockedHint('partner') || (needsPartner(values) ? 'Required for industry and company topics.' : null)}
                disabled={!editable('partner')}
                maxLength={limits.PARTNER_MAX}
              />
            </div>
          </RecordRow>
          <RecordRow label="Skills and courses">
            <div className="max-w-3xl space-y-5">
              <TextField
                appearance="portal"
                label="Skills (optional)"
                value={values.skills}
                onChange={set('skills')}
                error={errors.skills}
                hint={lockedHint('skills') || `Separate them with commas, e.g. Python, Machine Learning. Up to ${limits.MAX_SKILLS}.`}
                disabled={!editable('skills')}
              />
              <RecommendedCoursesPicker
                selected={values.recommendedCourseIds}
                options={options.courses.map((c) => ({ ...c, id: String(c.id) }))}
                max={limits.MAX_RECOMMENDED_COURSES}
                error={errors.recommendedCourseIds}
                disabled={!editable('recommendedCourseIds')}
                onChange={set('recommendedCourseIds')}
              />
            </div>
          </RecordRow>
        </RecordSheet>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={() => navigate(backTo)} disabled={Boolean(saving)} className={editing ? secondaryButtonClass : textLinkClass}>Cancel</button>
          {editing ? (
            <button type="submit" disabled={Boolean(saving)} className={primaryButtonClass}>{saving ? 'Saving…' : 'Save changes'}</button>
          ) : (
            <>
              <button type="submit" disabled={Boolean(saving)} className={secondaryButtonClass}>{saving === 'draft' ? 'Saving…' : 'Save as draft'}</button>
              <button type="button" onClick={() => submit('open')} disabled={Boolean(saving)} className={primaryButtonClass}>{saving === 'open' ? 'Publishing…' : 'Publish to students'}</button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
