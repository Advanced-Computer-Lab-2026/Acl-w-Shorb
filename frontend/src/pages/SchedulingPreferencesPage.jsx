import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Info,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { schedulingPreferenceApi } from '../api/schedulingPreferenceApi';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import FullPageLoader from '../components/FullPageLoader';
import errorMessage from '../utils/errorMessage';

const DAYS = [
  ['SAT', 'Saturday'],
  ['SUN', 'Sunday'],
  ['MON', 'Monday'],
  ['TUE', 'Tuesday'],
  ['WED', 'Wednesday'],
  ['THU', 'Thursday'],
  ['FRI', 'Friday'],
];

const PREFERENCE_TYPES = [
  { value: 'preferred_day', label: 'Prefer a day' },
  { value: 'avoided_day', label: 'Avoid a day' },
  { value: 'preferred_time_range', label: 'Prefer a time range' },
  { value: 'avoided_time_range', label: 'Avoid a time range' },
  { value: 'preferred_group', label: 'Prefer a course group' },
  { value: 'day_off', label: 'Request a day off' },
];

const COMPONENT_TYPES = [
  ['lecture', 'Lecture'],
  ['tutorial', 'Tutorial'],
  ['lab', 'Lab'],
];

const inputClass = 'mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-50 disabled:text-gray-500';

function minuteToTime(value) {
  if (value == null) return '';
  const hours = Math.floor(Number(value) / 60);
  const minutes = Number(value) % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function timeToMinute(value) {
  if (!value) return undefined;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function makeItem(kind = 'preferred_day') {
  return {
    kind,
    day: '',
    startTime: '',
    endTime: '',
    course: '',
    componentType: 'lecture',
    groupNumber: '',
  };
}

function itemFromApi(item, index) {
  const course = item.course && typeof item.course === 'object'
    ? item.course._id
    : item.course;
  return {
    ...item,
    key: item._id || `${item.kind}-${item.priority || index + 1}`,
    day: item.day || '',
    startTime: minuteToTime(item.startMinute),
    endTime: minuteToTime(item.endMinute),
    course: course || '',
    courseCode: item.course?.code,
    courseName: item.course?.name,
    groupNumber: item.groupNumber ?? '',
  };
}

function itemToApi(item) {
  const result = { kind: item.kind };
  if (['preferred_day', 'avoided_day', 'day_off'].includes(item.kind)) {
    result.day = item.day;
  }
  if (['preferred_time_range', 'avoided_time_range'].includes(item.kind)) {
    result.startMinute = timeToMinute(item.startTime);
    result.endMinute = timeToMinute(item.endTime);
  }
  if (item.kind === 'preferred_group') {
    result.course = item.course;
    result.componentType = item.componentType;
    result.groupNumber = Number(item.groupNumber);
  }
  return result;
}

function formatDeadline(deadline) {
  if (!deadline) return null;
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

function dayName(day) {
  return DAYS.find(([value]) => value === day)?.[1] || day;
}

function componentName(componentType) {
  return COMPONENT_TYPES.find(([value]) => value === componentType)?.[1] || componentType;
}

function preferenceDescription(item, courseOptions) {
  if (item.kind === 'preferred_day') return `Prefers ${dayName(item.day)}`;
  if (item.kind === 'avoided_day') return `Avoids ${dayName(item.day)}`;
  if (item.kind === 'day_off') return `Requests ${dayName(item.day)} off`;
  if (item.kind === 'preferred_time_range') return `Prefers ${item.startTime}–${item.endTime}`;
  if (item.kind === 'avoided_time_range') return `Avoids ${item.startTime}–${item.endTime}`;
  if (item.kind === 'preferred_group') {
    const course = courseOptions.find((option) => option.id === item.course);
    const code = item.courseCode || course?.code || 'Course';
    return `Prefers ${code} · ${componentName(item.componentType)} · Group ${item.groupNumber}`;
  }
  return PREFERENCE_TYPES.find((type) => type.value === item.kind)?.label || 'Scheduling preference';
}

function PreferenceComposer({
  item,
  note,
  priority,
  count,
  courseOptions,
  disabled,
  saving,
  isEditing,
  onItemChange,
  onNoteChange,
  onPriorityChange,
  onSubmit,
  onCancel,
}) {
  const change = (field) => (event) => onItemChange(field, event.target.value);
  const isDay = ['preferred_day', 'avoided_day', 'day_off'].includes(item.kind);
  const isTime = ['preferred_time_range', 'avoided_time_range'].includes(item.kind);
  const availableGroups = courseOptions
    .find((course) => course.id === item.course)
    ?.groups
    ?.filter((group) => group.type === item.componentType) || [];

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-gray-100 pb-4 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">
            {isEditing ? 'Edit preference' : 'Create preference'}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-gray-900">
            {isEditing ? 'Update this scheduling preference' : 'What should your Advisor know?'}
          </h2>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          Priority
          <select
            aria-label={isEditing ? 'Preference priority' : 'Priority for new preference'}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            value={priority}
            onChange={(event) => onPriorityChange(Number(event.target.value))}
            disabled={disabled || saving}
          >
            {Array.from({ length: count + (isEditing ? 0 : 1) }, (_, index) => index + 1).map((rank) => (
              <option key={rank} value={rank}>{rank}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-gray-700">
          Preference
          <select className={inputClass} value={item.kind} disabled={disabled || saving} onChange={change('kind')}>
            {PREFERENCE_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        </label>

        {isDay && (
          <label className="text-sm font-medium text-gray-700">
            Day
            <select className={inputClass} value={item.day} required disabled={disabled || saving} onChange={change('day')}>
              <option value="">Choose a day</option>
              {DAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}

        {isTime && (
          <>
            <label className="text-sm font-medium text-gray-700">
              Start time
              <input className={inputClass} type="time" value={item.startTime} required disabled={disabled || saving} onChange={change('startTime')} />
            </label>
            <label className="text-sm font-medium text-gray-700">
              End time
              <input className={inputClass} type="time" value={item.endTime} required disabled={disabled || saving} onChange={change('endTime')} />
            </label>
          </>
        )}

        {item.kind === 'preferred_group' && (
          <>
            <label className="text-sm font-medium text-gray-700">
              Course
              <select className={inputClass} value={item.course} required disabled={disabled || saving} onChange={change('course')}>
                <option value="">Choose a course</option>
                {courseOptions.map((course) => (
                  <option key={course.id} value={course.id}>{course.code} · {course.name}</option>
                ))}
              </select>
              {courseOptions.length === 0 && (
                <span className="mt-1 block text-xs font-normal text-gray-500">No published courses are available for this term.</span>
              )}
            </label>
            <label className="text-sm font-medium text-gray-700">
              Class type
              <select
                className={inputClass}
                value={item.componentType}
                disabled={disabled || saving}
                onChange={change('componentType')}
              >
                {COMPONENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">
              Group number
              <select className={inputClass} value={item.groupNumber} required disabled={disabled || saving || availableGroups.length === 0} onChange={change('groupNumber')}>
                <option value="">Choose a group</option>
                {availableGroups.map((group) => (
                  <option key={group.groupNumber} value={group.groupNumber}>Group {group.groupNumber}</option>
                ))}
              </select>
              {item.course && availableGroups.length === 0 && (
                <span className="mt-1 block text-xs font-normal text-gray-500">No groups are available for this class type.</span>
              )}
            </label>
          </>
        )}

        <label className="text-sm font-medium text-gray-700 sm:col-span-2">
          Note <span className="font-normal text-gray-400">· optional</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            disabled={disabled || saving}
            placeholder="Add context for your Advisor…"
            className={`${inputClass} resize-y`}
          />
          <span className="mt-1 block text-right text-xs font-normal tabular-nums text-gray-400">{note.length}/1000</span>
        </label>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" icon={X} disabled={saving} onClick={onCancel}>Cancel</Button>
        <Button type="submit" icon={CheckCircle2} loading={saving} loadingText={isEditing ? 'Saving…' : 'Submitting…'} disabled={disabled}>
          {isEditing ? 'Save changes' : 'Submit preference'}
        </Button>
      </div>
    </form>
  );
}

function SubmittedPreference({ item, courseOptions, canEdit, deleteConfirmation, deleting, onEdit, onDelete, onCancelDelete }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold tabular-nums text-indigo-800">
          {item.priority}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">{preferenceDescription(item, courseOptions)}</h3>
            <div className="flex items-center gap-2">
              {canEdit ? (
                <>
                  <Button type="button" variant="secondary" icon={Pencil} onClick={() => onEdit(item)}>
                    Edit
                  </Button>
                  <Button type="button" variant="danger" icon={Trash2} onClick={() => onDelete(item.key)}>
                    Delete
                  </Button>
                </>
              ) : (
                <span className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-500">Read only</span>
              )}
            </div>
          </div>
          {item.note && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-600">{item.note}</p>}
          {deleteConfirmation && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-sm font-medium text-red-800">Delete this preference?</p>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" disabled={deleting} onClick={onCancelDelete}>Cancel</Button>
                <Button type="button" variant="danger" icon={Trash2} loading={deleting} loadingText="Deleting…" onClick={() => onDelete(item.key, true)}>
                  Confirm delete
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function SchedulingPreferencesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [legacyNote, setLegacyNote] = useState('');
  const [term, setTerm] = useState(null);
  const [courseOptions, setCourseOptions] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState(() => makeItem());
  const [draftNote, setDraftNote] = useState('');
  const [draftPriority, setDraftPriority] = useState(1);
  const [editingPreferenceId, setEditingPreferenceId] = useState(null);
  const [deleteConfirmationId, setDeleteConfirmationId] = useState(null);
  const [deletingPreferenceId, setDeletingPreferenceId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fetchPreferences = useCallback(async () => {
    try {
      const data = await schedulingPreferenceApi.getMyPreferences();
      setTerm(data.term || null);
      setItems((data.items || [])
        .map(itemFromApi)
        .sort((left, right) => left.priority - right.priority));
      setDraftPriority((data.items || []).length + 1);
      setLegacyNote(data.note || '');
      setCourseOptions(data.courseOptions || []);
      setUpdatedAt(data.updatedAt || null);
      setCanEdit(Boolean(data.canEdit));
    } catch (requestError) {
      setError(errorMessage(requestError, 'We could not load your scheduling preferences. Please try again.'));
      setCanEdit(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const request = window.setTimeout(() => fetchPreferences(), 0);
    return () => window.clearTimeout(request);
  }, [fetchPreferences]);

  const deadlineLabel = useMemo(() => formatDeadline(term?.advisingDeadline), [term?.advisingDeadline]);

  if (user?.role !== ROLES.STUDENT || user?.studentType !== 'advising') {
    return <Navigate to="/student" replace />;
  }

  if (loading) return <FullPageLoader />;

  const disabled = !canEdit || !term;

  const openFreshComposer = () => {
    setEditingPreferenceId(null);
    setDraft(makeItem());
    setDraftNote('');
    setDraftPriority(1);
    setComposerOpen(true);
    setError('');
    setNotice('');
  };

  const openEditComposer = (item) => {
    setEditingPreferenceId(item.key);
    setDraft({ ...item });
    setDraftNote(item.note || '');
    setDraftPriority(item.priority);
    setComposerOpen(true);
    setDeleteConfirmationId(null);
    setError('');
    setNotice('');
  };

  const updateDraft = (field, value) => {
    setDraft((current) => ({
      ...current,
      [field]: value,
      ...(field === 'course' || field === 'componentType' ? { groupNumber: '' } : {}),
    }));
    setNotice('');
  };

  const submitPreference = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = {
        item: itemToApi(draft),
        note: draftNote.trim(),
        priority: draftPriority,
      };
      const data = editingPreferenceId
        ? await schedulingPreferenceApi.updateMyPreference(editingPreferenceId, payload)
        : await schedulingPreferenceApi.addMyPreference(payload);
      setItems((data.items || [])
        .map(itemFromApi)
        .sort((left, right) => left.priority - right.priority));
      setLegacyNote(data.note || '');
      setTerm(data.term || term);
      setCourseOptions(data.courseOptions || courseOptions);
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      setCanEdit(Boolean(data.canEdit));
      setComposerOpen(false);
      setEditingPreferenceId(null);
      setDraft(makeItem());
      setDraftNote('');
      setDraftPriority((data.items || []).length + 1);
      setNotice(editingPreferenceId ? 'Your preference has been updated.' : 'Your preference has been submitted.');
    } catch (requestError) {
      setError(errorMessage(requestError, 'We could not submit your preference. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const deletePreference = async (preferenceId, confirmed = false) => {
    if (!confirmed) {
      setDeleteConfirmationId(preferenceId);
      return;
    }
    setError('');
    setNotice('');
    setDeletingPreferenceId(preferenceId);
    try {
      const data = await schedulingPreferenceApi.deleteMyPreference(preferenceId);
      setItems((data.items || []).map(itemFromApi).sort((left, right) => left.priority - right.priority));
      setLegacyNote(data.note || '');
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      setCourseOptions(data.courseOptions || courseOptions);
      if (editingPreferenceId === preferenceId) {
        setComposerOpen(false);
        setEditingPreferenceId(null);
      }
      setDraftPriority((data.items || []).length + 1);
      setDeleteConfirmationId(null);
      setNotice('Your preference has been deleted.');
    } catch (requestError) {
      setError(errorMessage(requestError, 'We could not delete this preference. Please try again.'));
    } finally {
      setDeletingPreferenceId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-7 pb-10">
      <header className="space-y-4">
        <Link
          to="/student"
          className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-indigo-700 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Student home
        </Link>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Advising · Schedule planning</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-gray-950">Scheduling preferences</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
              Tell your Advisor what works best for you. Your preferences guide planning, but they cannot override academic or scheduling requirements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
              <CalendarDays aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-700" />
              <div>
                <p className="font-semibold">{term?.name || 'Current advising term'}</p>
                <p className="mt-0.5 text-xs text-indigo-800">
                  {deadlineLabel ? `Submit by ${deadlineLabel}` : 'Preferences are accepted before the advising deadline'}
                </p>
              </div>
            </div>
            <Button type="button" icon={Plus} disabled={disabled || saving} onClick={openFreshComposer}>
              Add preference
            </Button>
          </div>
        </div>
      </header>

      <Alert variant="notice" icon={Info}>
        Preferences are considered in priority order when feasible. Required courses, prerequisites, available sections, timetable conflicts, capacity, and credit-hour rules always take precedence.
      </Alert>
      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}
      {!canEdit && term && (
        <Alert variant="warning">
          The advising deadline has passed or preference editing is closed. Your submitted preferences are shown read-only.
        </Alert>
      )}

      {composerOpen && !editingPreferenceId && (
        <PreferenceComposer
          item={draft}
          note={draftNote}
          priority={draftPriority}
          count={items.length}
          isEditing={Boolean(editingPreferenceId)}
          courseOptions={courseOptions}
          disabled={disabled}
          saving={saving}
          onItemChange={updateDraft}
          onNoteChange={(value) => { setDraftNote(value); setNotice(''); }}
          onPriorityChange={setDraftPriority}
          onSubmit={submitPreference}
          onCancel={() => { setComposerOpen(false); setEditingPreferenceId(null); }}
        />
      )}

      <section aria-labelledby="submitted-preferences-title" className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 id="submitted-preferences-title" className="text-lg font-semibold text-gray-900">Submitted preferences</h2>
            <p className="mt-1 text-sm text-gray-500">Your submitted preferences are ordered by priority.</p>
          </div>
          {updatedAt && <p className="text-xs text-gray-500">Last updated {formatDeadline(updatedAt)}</p>}
        </div>

        {legacyNote && (
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Earlier general note</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{legacyNote}</p>
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
              <Clock3 aria-hidden="true" className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">No submitted preferences yet</h3>
            <p className="mt-1 text-sm text-gray-500">Choose Add preference to submit your first scheduling preference.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {[...items]
              .sort((left, right) => left.priority - right.priority)
              .map((item) => (
                editingPreferenceId === item.key ? (
                  <PreferenceComposer
                    key={item.key}
                    item={draft}
                    note={draftNote}
                    priority={draftPriority}
                    count={items.length}
                    isEditing
                    courseOptions={courseOptions}
                    disabled={disabled}
                    saving={saving}
                    onItemChange={updateDraft}
                    onNoteChange={(value) => { setDraftNote(value); setNotice(''); }}
                    onPriorityChange={setDraftPriority}
                    onSubmit={submitPreference}
                    onCancel={() => { setComposerOpen(false); setEditingPreferenceId(null); }}
                  />
                ) : (
                  <SubmittedPreference
                    key={item.key}
                    item={item}
                    courseOptions={courseOptions}
                    canEdit={canEdit}
                    deleteConfirmation={deleteConfirmationId === item.key}
                    deleting={deletingPreferenceId === item.key}
                    onEdit={openEditComposer}
                    onDelete={deletePreference}
                    onCancelDelete={() => setDeleteConfirmationId(null)}
                  />
                )
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
