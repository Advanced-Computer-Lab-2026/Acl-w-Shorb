import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Info, Plus, Trash2 } from 'lucide-react';
import OxfordButton from '../ui/OxfordButton';
import { controlClass, fieldLabelClass, textLinkClass } from '../ui/oxford';
import { DEFAULT_SCHEDULE_CONFIG } from '../../constants/schedulePeriods';
import { COMPONENT_TYPES, DAYS, minuteToTime, preferenceDescription, schedulePeriodRange } from '../../utils/schedulingPreferences';
import errorMessage from '../../utils/errorMessage';

const STEPS = [
  { key: 'days', label: 'Days', types: [['preferred_day', 'Prefer a day'], ['avoided_day', 'Avoid a day']] },
  { key: 'times', label: 'Time periods', types: [['preferred_time_range', 'Prefer a period'], ['avoided_time_range', 'Avoid a period']] },
  { key: 'groups', label: 'Groups & days off', types: [['preferred_group', 'Prefer a course group'], ['day_off', 'Request a day off']] },
  { key: 'priorities', label: 'Priorities & note' },
  { key: 'review', label: 'Review' },
];
const MAX_PREFERENCES = 50;
const LABELS = Object.fromEntries(STEPS.flatMap((step) => step.types ?? []));
const inputClass = `${controlClass()} mt-1`;

function toDraft(items) {
  return [...(items || [])].sort((left, right) => left.priority - right.priority).map((item, index) => ({
    ...item,
    key: item._id || `saved-${index}`,
    courseCode: item.course?.code,
    course: item.course?._id ?? item.course ?? '',
    startTime: minuteToTime(item.startMinute),
    endTime: minuteToTime(item.endMinute),
  }));
}

function toMinutes(time) {
  const [hours, minutes] = (time || '').split(':').map(Number);
  return hours * 60 + minutes;
}

function toSubmission(item, index) {
  const fields = { kind: item.kind, priority: index + 1, note: item.note?.trim() || '' };
  if (item.kind === 'preferred_group') {
    return { ...fields, course: item.course, componentType: item.componentType, groupNumber: Number(item.groupNumber) };
  }
  if (item.kind.endsWith('time_range')) {
    return { ...fields, startMinute: toMinutes(item.startTime), endMinute: toMinutes(item.endTime) };
  }
  return { ...fields, day: item.day };
}

function availableGroups(item, courses) {
  return courses.find((course) => course.id === item.course)?.groups?.filter((group) => group.type === item.componentType) || [];
}

function preferenceProblem(item, courses) {
  if (item.kind === 'preferred_group') {
    if (!courses.some((course) => course.id === item.course)) return 'Choose a published course.';
    if (!availableGroups(item, courses).some((group) => group.groupNumber === Number(item.groupNumber))) {
      return 'Choose an available group for this course and class type.';
    }
  } else if (item.kind.endsWith('time_range')) {
    if (!item.startTime || !item.endTime) return 'Choose a starting period.';
    if (toMinutes(item.endTime) <= toMinutes(item.startTime)) return 'Choose an ending period at or after the starting period.';
  } else if (!DAYS.some(([day]) => day === item.day)) {
    return 'Choose a teaching day from Saturday through Thursday.';
  }
  return '';
}

function PeriodFields({ item, onChange }) {
  const { periods } = DEFAULT_SCHEDULE_CONFIG;
  const range = schedulePeriodRange(item.startTime, item.endTime);
  const endPeriods = range ? periods.slice(periods.indexOf(range.start)) : [];
  const legacyRange = !range && item.startTime && item.endTime;
  const periodOption = ({ id, title, startTime, endTime }) => (
    <option key={id} value={id}>{title} · {startTime}–{endTime}</option>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {legacyRange && (
        <p className="text-sm text-muted sm:col-span-2">Saved time range {item.startTime}–{item.endTime}. Choose a period to replace it.</p>
      )}
      <label className={fieldLabelClass}>
        Start period
        <select className={inputClass} value={range?.start.id || ''} onChange={(event) => {
          const start = periods.find((period) => period.id === event.target.value);
          const end = range?.end.startTime >= start.startTime ? range.end : start;
          onChange({ startTime: start.startTime, endTime: end.endTime });
        }}>
          <option value="" disabled>Choose a period</option>
          {periods.map(periodOption)}
        </select>
      </label>
      <label className={fieldLabelClass}>
        End period
        <select className={inputClass} value={range?.end.id || ''} disabled={!range} onChange={(event) => {
          const end = endPeriods.find((period) => period.id === event.target.value);
          onChange({ endTime: end.endTime });
        }}>
          {!range && <option value="">Choose a start period first</option>}
          {endPeriods.map(periodOption)}
        </select>
      </label>
    </div>
  );
}

function PreferenceFields({ item, courses, onChange }) {
  const set = (field) => (event) => onChange({ [field]: event.target.value });
  if (item.kind === 'preferred_group') {
    const groups = availableGroups(item, courses);
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={`${fieldLabelClass} sm:col-span-2`}>
          Course
          <select className={inputClass} value={item.course} onChange={(event) => onChange({ course: event.target.value, groupNumber: '' })}>
            <option value="">Choose a course</option>
            {item.course && !courses.some((course) => course.id === item.course) && <option value={item.course} disabled>{item.courseCode || 'Saved course'} · unavailable</option>}
            {courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}
          </select>
        </label>
        <label className={fieldLabelClass}>
          Class type
          <select className={inputClass} value={item.componentType} onChange={(event) => onChange({ componentType: event.target.value, groupNumber: '' })}>
            {COMPONENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={fieldLabelClass}>
          Group number
          <select className={inputClass} value={item.groupNumber || ''} disabled={!groups.length} onChange={set('groupNumber')}>
            <option value="">Choose a group</option>
            {item.groupNumber && !groups.some((group) => group.groupNumber === Number(item.groupNumber)) &&
              <option value={item.groupNumber} disabled>Group {item.groupNumber} · unavailable</option>}
            {groups.map(({ groupNumber }) => <option key={groupNumber} value={groupNumber}>Group {groupNumber}</option>)}
          </select>
        </label>
        {item.course && !groups.length && <p className="text-sm text-muted sm:col-span-2">No groups are available for this course and class type.</p>}
      </div>
    );
  }

  if (item.kind.endsWith('time_range')) {
    return <PeriodFields item={item} onChange={onChange} />;
  }

  return (
    <label className={fieldLabelClass}>
      Day
      <select className={inputClass} value={item.day || ''} onChange={set('day')}>
        <option value="">Choose a day</option>
        {item.day === 'FRI' && <option value="FRI" disabled>Friday · unavailable</option>}
        {DAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
}

export function PreferenceSummary({ items = [], note, courseOptions, empty }) {
  const ranked = [...items].sort((left, right) => left.priority - right.priority);
  return (
    <>
      {ranked.length ? (
        <ol className="divide-y divide-rule" aria-label="Preferences, highest priority first">
          {ranked.map((item, index) => (
            <li key={item.key || item._id || index} className="flex gap-3 py-3">
              <span aria-hidden="true" className="w-7 shrink-0 font-serif text-xl font-semibold tabular-nums text-indigo-600">{index + 1}</span>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-ink">{preferenceDescription(item, courseOptions)}</p>
                {item.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{item.note}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-muted">{empty}</p>}
      {note && (
        <div className="border-t border-rule pt-3">
          <h3 className="text-sm font-semibold text-ink">Additional note</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{note}</p>
        </div>
      )}
    </>
  );
}

export function PreferenceRegister({ items = [], note, courseOptions }) {
  const ranked = [...items].sort((left, right) => left.priority - right.priority);
  const groups = [
    ['Days', ['preferred_day', 'avoided_day']],
    ['Time periods', ['preferred_time_range', 'avoided_time_range']],
    ['Preferred groups', ['preferred_group']],
    ['Desired days off', ['day_off']],
  ];
  return (
    <dl className="preference-register">
      {groups.map(([label, kinds]) => {
        const preferences = ranked.filter((item) => kinds.includes(item.kind));
        return (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{preferences.length ? preferences.map((item, index) => (
              <div key={item._id || index}>
                {preferenceDescription(item, courseOptions)}
                {item.note && <p className="text-sm text-muted">{item.note}</p>}
              </div>
            )) : <span className="text-muted">Not specified</span>}</dd>
          </div>
        );
      })}
      <div><dt>Priorities</dt><dd>{ranked.length ? <ol className="list-inside list-decimal space-y-1">{ranked.map((item, index) => <li key={item._id || index}>{preferenceDescription(item, courseOptions)}</li>)}</ol> : 'Not specified'}</dd></div>
      <div><dt>Additional note</dt><dd>{note || 'Not specified'}</dd></div>
    </dl>
  );
}

export default function SchedulingPreferenceRequest({ data, onSubmit, onCancel }) {
  const [items, setItems] = useState(() => toDraft(data.items));
  const [note, setNote] = useState(data.note || '');
  const [stepIndex, setStepIndex] = useState(0);
  const [invalidKey, setInvalidKey] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(0);
  const stepHeading = useRef(null);
  const previousStep = useRef(stepIndex);
  const courses = data.courseOptions || [];
  const step = STEPS[stepIndex];
  const review = step.key === 'review';
  const categoryItems = step.types && items.filter((item) => step.types.some(([kind]) => kind === item.kind));

  useEffect(() => {
    if (stepIndex === previousStep.current) return;
    previousStep.current = stepIndex;
    stepHeading.current?.focus();
  }, [stepIndex]);

  const goTo = (index) => {
    setStepIndex(index);
    setInvalidKey(null);
    setError('');
  };

  const addPreference = (kind) => {
    const key = `new-${nextKey.current++}`;
    setItems((current) => [...current, { key, kind, startTime: '', endTime: '', course: '', componentType: 'lecture' }]);
    setNotice('');
  };

  const changePreference = (key, fields) => {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...fields } : item));
    setNotice('');
  };

  const movePreference = (index, direction) => {
    setItems((current) => {
      const reordered = [...current];
      const [item] = reordered.splice(index, 1);
      reordered.splice(index + direction, 0, item);
      return reordered;
    });
    setNotice('');
  };

  const validate = (preferences) => {
    const invalid = preferences.find((item) => preferenceProblem(item, courses));
    if (!invalid) return true;
    const index = STEPS.findIndex((candidate) => candidate.types?.some(([kind]) => kind === invalid.kind));
    if (index !== -1) goTo(index);
    setInvalidKey(invalid.key);
    return false;
  };

  const selectStep = (key) => {
    if (saving || (key === 'review' && !validate(items))) return;
    goTo(STEPS.findIndex((candidate) => candidate.key === key));
  };

  const submit = async () => {
    if (saving || !validate(items)) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const saved = await onSubmit({ items: items.map(toSubmission), note: note.trim() });
      if (saved) {
        setItems(toDraft(saved.items));
        setNote(saved.note || '');
        setNotice('Your scheduling preferences were submitted.');
      }
    } catch (requestError) {
      setError(errorMessage(requestError, 'Could not submit your preferences. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="preference-wizard" aria-labelledby="preference-step-heading">
          <nav className="preference-steps" aria-label="Preference steps">
            {STEPS.map((candidate, index) => (
              <button key={candidate.key} type="button" disabled={saving} aria-current={index === stepIndex ? 'step' : undefined} className={index < stepIndex ? 'is-complete' : ''} onClick={() => selectStep(candidate.key)}>
                <span className="preference-step-number">{index + 1}</span>
                <span>{candidate.label}</span>
              </button>
            ))}
          </nav>
          <div className="preference-form">
            <h2 id="preference-step-heading" ref={stepHeading} tabIndex={-1} className="font-serif text-2xl font-semibold text-ink">{step.label}</h2>
            <div className="preference-fields space-y-4" role="region" aria-label={`${step.label} preferences`} tabIndex={0}>
            {categoryItems && (
              <>
                {categoryItems.map((item) => (
                  <fieldset key={item.key} className="min-w-0 space-y-2 rounded-sm border border-rule px-3 pb-3">
                    <legend className="px-1 text-sm font-semibold text-ink">{LABELS[item.kind]}</legend>
                    <PreferenceFields item={item} courses={courses} onChange={(fields) => changePreference(item.key, fields)} />
                    {invalidKey === item.key && preferenceProblem(item, courses) && <p role="alert" className="text-sm text-maroon">{preferenceProblem(item, courses)}</p>}
                    <button type="button" className={`${textLinkClass} text-maroon`} onClick={() => {
                      setItems((current) => current.filter((entry) => entry.key !== item.key));
                      setNotice('');
                    }}>
                      <Trash2 aria-hidden="true" className="size-4" /> Remove preference
                    </button>
                  </fieldset>
                ))}
                <div className="flex flex-wrap gap-2">
                  {step.types.map(([kind, label]) => (
                    <OxfordButton key={kind} icon={Plus} variant="secondary" disabled={items.length >= MAX_PREFERENCES || (kind === 'preferred_group' && !courses.length)} onClick={() => addPreference(kind)}>
                      {label}
                    </OxfordButton>
                  ))}
                </div>
                {items.length >= MAX_PREFERENCES && <p className="text-sm text-muted">You can include up to 50 preferences.</p>}
                {step.key === 'groups' && !courses.length && <p className="text-sm text-muted">No published courses are available for this term.</p>}
              </>
            )}

            {step.key === 'priorities' && (
              <>
                {items.length ? (
                  <ol className="divide-y divide-rule border-y border-rule">
                    {items.map((item, index) => (
                      <li key={item.key} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2 py-3">
                        <span aria-hidden="true" className="font-serif text-xl tabular-nums text-indigo-600">{index + 1}</span>
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-ink">
                            {preferenceProblem(item, courses) ? LABELS[item.kind] : preferenceDescription(item, courses)}
                          </p>
                          <details>
                            <summary className="cursor-pointer py-2 text-sm text-indigo-600">Preference note</summary>
                            <textarea rows={2} maxLength={1000} className={inputClass} aria-label={`Note for priority ${index + 1}`} value={item.note || ''} onChange={(event) => changePreference(item.key, { note: event.target.value })} />
                          </details>
                        </div>
                        <div className="flex flex-wrap content-start gap-1">
                          <button type="button" className="grid size-11 place-items-center rounded-sm border border-rule text-indigo-600 hover:bg-indigo-50 disabled:opacity-40" aria-label={`Move preference ${index + 1} up`} disabled={index === 0} onClick={() => movePreference(index, -1)}><ArrowUp aria-hidden="true" className="size-4" /></button>
                          <button type="button" className="grid size-11 place-items-center rounded-sm border border-rule text-indigo-600 hover:bg-indigo-50 disabled:opacity-40" aria-label={`Move preference ${index + 1} down`} disabled={index === items.length - 1} onClick={() => movePreference(index, 1)}><ArrowDown aria-hidden="true" className="size-4" /></button>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-sm text-muted">Add preferences to rank them.</p>}
                <label className={fieldLabelClass}>
                  Additional note <span className="font-normal text-muted">(optional)</span>
                  <textarea rows={4} maxLength={1000} className={inputClass} value={note} onChange={(event) => { setNote(event.target.value); setNotice(''); }} />
                  <span className="mt-1 block text-right text-xs font-normal tabular-nums text-muted">{note.length}/1000</span>
                </label>
              </>
            )}

            {review && (
              <PreferenceSummary items={items.map((item, index) => ({ ...item, priority: index + 1 }))} note={note} courseOptions={courses} empty="No preferences added." />
            )}

            {error && <p role="alert" className="text-sm font-semibold text-maroon">{error}</p>}
            {notice && <p role="status" className="text-sm font-semibold text-indigo-600">{notice}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4">
              {onCancel && <OxfordButton variant="secondary" disabled={saving} onClick={onCancel}>Cancel editing</OxfordButton>}
              {stepIndex > 0 && <OxfordButton variant="secondary" disabled={saving} onClick={() => goTo(stepIndex - 1)}>Back</OxfordButton>}
              <div className="ml-auto">
                {review ? (
                  <OxfordButton loading={saving} loadingText="Submitting…" onClick={submit}>
                    {data.updatedAt ? 'Save changes' : 'Submit preferences'}
                  </OxfordButton>
                ) : (
                  <OxfordButton onClick={() => { if (validate(categoryItems || items)) goTo(stepIndex + 1); }}>Continue</OxfordButton>
                )}
              </div>
            </div>
          </div>
      </section>

      <aside className="flex items-start gap-3 rounded-sm bg-indigo-50 px-4 py-3 text-sm text-indigo-600">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>Your advisor will consider these preferences alongside course requirements, availability, and timetable rules.</p>
      </aside>
    </>
  );
}
