import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { schedulingPreferenceApi } from '../api/schedulingPreferenceApi';
import { termApi } from '../api/termApi';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import Button from '../components/ui/Button';
import FullPageLoader from '../components/FullPageLoader';
import errorMessage from '../utils/errorMessage';
import { getDeadlineStatus } from '../utils/schedule';
import { DAYS, COMPONENT_TYPES, minuteToTime, preferenceDescription } from '../utils/schedulingPreferences';

const PREFERENCE_TYPES = [
  { value: 'preferred_day', label: 'Prefer a day' },
  { value: 'avoided_day', label: 'Avoid a day' },
  { value: 'preferred_time_range', label: 'Prefer a time range' },
  { value: 'avoided_time_range', label: 'Avoid a time range' },
  { value: 'preferred_group', label: 'Prefer a course group' },
  { value: 'day_off', label: 'Request a day off' },
];

const inputClass = 'mt-1 block w-full rounded-md border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-50 disabled:text-gray-500';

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
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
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
  const noteInput = useRef(null);
  const change = (field) => (event) => onItemChange(field, event.target.value);
  const isDay = ['preferred_day', 'avoided_day', 'day_off'].includes(item.kind);
  const isTime = ['preferred_time_range', 'avoided_time_range'].includes(item.kind);
  const availableGroups = courseOptions
    .find((course) => course.id === item.course)
    ?.groups
    ?.filter((group) => group.type === item.componentType) || [];

  useEffect(() => {
    const textarea = noteInput.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [note]);

  return (
    <form
      onSubmit={onSubmit}
      className={isEditing ? 'space-y-4 py-3' : 'space-y-4 border-y border-gray-200 py-4'}
    >
      <div className="flex flex-col justify-between gap-3 border-b border-gray-200 pb-3 sm:flex-row sm:items-center">
        <h2 className="text-lg font-semibold text-gray-900">{isEditing ? 'Edit preference' : 'New preference'}</h2>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          Priority
          <select
            aria-label={isEditing ? 'Preference priority' : 'Priority for new preference'}
            className="rounded-md border border-gray-200 bg-white px-2.5 py-2 text-sm text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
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

      <div className="grid gap-4 sm:grid-cols-2">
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
          Note <span className="font-normal text-gray-500">(optional)</span>
          <textarea
            ref={noteInput}
            rows={4}
            maxLength={1000}
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            disabled={disabled || saving}
            placeholder="Add context for your advisor…"
            className={`${inputClass} resize-none overflow-hidden`}
          />
          <span className="mt-1 block text-right text-xs font-normal tabular-nums text-gray-400">{note.length}/1000</span>
        </label>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:justify-end">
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
    <article className="py-3">
      <div className="flex items-start gap-3">
        <span className="shrink-0 pt-0.5 text-sm font-semibold tabular-nums text-gray-600">
          Priority {item.priority}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">{preferenceDescription(item, courseOptions)}</h3>
            {canEdit && (
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" icon={Pencil} onClick={() => onEdit(item)}>
                  Edit
                </Button>
                <Button type="button" variant="danger" icon={Trash2} onClick={() => onDelete(item.key)}>
                  Delete
                </Button>
              </div>
            )}
          </div>
          {item.note && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-600">{item.note}</p>}
          {deleteConfirmation && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-red-200 pt-3">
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
  const [serverCanEdit, setServerCanEdit] = useState(false);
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
  const [loadError, setLoadError] = useState('');
  const [loadErrorStatus, setLoadErrorStatus] = useState(null);
  const [notice, setNotice] = useState('');
  const [submittedPreferencesVisible, setSubmittedPreferencesVisible] = useState(false);
  const statusHeadingRef = useRef(null);
  const submittedPreferencesRef = useRef(null);
  const deadline = term?.advisingClosesAt ?? term?.advisingDeadline;
  const deadlineStatus = useDeadlineStatus(deadline);
  const { refreshDeadline } = deadlineStatus;

  const fetchPreferences = useCallback(async () => {
    let data;
    try {
      data = await schedulingPreferenceApi.getMyPreferences();
      // The preferences response has the stored date. The term gives the effective cutoff.
      const termDetails = await termApi.getById(data.term.id);
      const advisingClosesAt = termDetails.advisingClosesAt ?? termDetails.advisingDeadline ?? data.term.advisingDeadline;
      const canEdit = termDetails.advisingOpen ?? Boolean(data.canEdit);
      if (canEdit && !getDeadlineStatus(advisingClosesAt).isKnown) {
        setLoadError('Could not load the advising deadline.');
        setLoadErrorStatus(null);
        setServerCanEdit(false);
        return null;
      }
      refreshDeadline();
      setLoadError('');
      setLoadErrorStatus(null);
      setTerm({ ...data.term, advisingClosesAt });
      setItems((data.items || [])
        .map(itemFromApi)
        .sort((left, right) => left.priority - right.priority));
      setDraftPriority((data.items || []).length + 1);
      setLegacyNote(data.note || '');
      setCourseOptions(data.courseOptions || []);
      setUpdatedAt(data.updatedAt || null);
      setServerCanEdit(canEdit);
      return { ...data, canEdit };
    } catch (requestError) {
      setLoadError(errorMessage(requestError, data ? 'Could not load the advising deadline.' : 'We could not load your scheduling preferences.'));
      setLoadErrorStatus(data ? null : requestError?.response?.status || null);
      setServerCanEdit(false);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshDeadline]);

  useEffect(() => {
    const request = window.setTimeout(() => fetchPreferences(), 0);
    return () => window.clearTimeout(request);
  }, [fetchPreferences]);

  const deadlineLabel = useMemo(() => formatDeadline(deadline), [deadline]);
  const deadlinePassed = Boolean(term) && (!serverCanEdit || deadlineStatus.isPassed);
  const canEdit = Boolean(term) && !deadlinePassed;
  const statusPageActive = !loading && (Boolean(loadError) || deadlinePassed);

  useEffect(() => {
    if (statusPageActive) statusHeadingRef.current?.focus();
  }, [statusPageActive]);

  useEffect(() => {
    if (!deadlinePassed || !submittedPreferencesVisible) return;
    const section = submittedPreferencesRef.current;
    section?.scrollIntoView({ block: 'start' });
    section?.querySelector('#submitted-preferences-title')?.focus({ preventScroll: true });
  }, [deadlinePassed, submittedPreferencesVisible]);

  if (user?.role !== ROLES.STUDENT || user?.studentType !== 'advising') {
    return <Navigate to="/student" replace />;
  }

  if (loading) return <FullPageLoader />;

  const disabled = !canEdit;

  const refreshAfterForbiddenWrite = async (requestError, fallback) => {
    if (requestError?.response?.status !== 403) return false;
    setError('');
    setNotice('');
    setLoadError('');
    setLoadErrorStatus(null);
    setLoading(true);
    const data = await fetchPreferences();
    if (data && !data.canEdit) {
      setComposerOpen(false);
      setEditingPreferenceId(null);
      setDeleteConfirmationId(null);
    } else if (data) {
      setError(errorMessage(requestError, fallback));
    }
    return true;
  };

  const retryLoading = () => {
    setLoadError('');
    setLoadErrorStatus(null);
    setLoading(true);
    fetchPreferences();
  };

  const updateAvailability = (data) => {
    if (data.term?.id !== term.id || data.term?.advisingDeadline !== term.advisingDeadline) {
      retryLoading();
      return;
    }
    setServerCanEdit(Boolean(data.canEdit));
    refreshDeadline();
  };

  const toggleSubmittedPreferences = () => {
    setSubmittedPreferencesVisible((visible) => !visible);
  };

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
    if (disabled || saving || getDeadlineStatus(deadline, refreshDeadline()).isPassed) return;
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
      setCourseOptions(data.courseOptions || courseOptions);
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      updateAvailability(data);
      setComposerOpen(false);
      setEditingPreferenceId(null);
      setDraft(makeItem());
      setDraftNote('');
      setDraftPriority((data.items || []).length + 1);
      setNotice(editingPreferenceId ? 'Your preference has been updated.' : 'Your preference has been submitted.');
    } catch (requestError) {
      const stateRefreshed = await refreshAfterForbiddenWrite(
        requestError,
        'We could not submit your preference. Please try again.',
      );
      if (!stateRefreshed) {
        setError(errorMessage(requestError, 'We could not submit your preference. Please try again.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const deletePreference = async (preferenceId, confirmed = false) => {
    if (disabled || getDeadlineStatus(deadline, refreshDeadline()).isPassed) return;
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
      updateAvailability(data);
      if (editingPreferenceId === preferenceId) {
        setComposerOpen(false);
        setEditingPreferenceId(null);
      }
      setDraftPriority((data.items || []).length + 1);
      setDeleteConfirmationId(null);
      setNotice('Your preference has been deleted.');
    } catch (requestError) {
      const stateRefreshed = await refreshAfterForbiddenWrite(
        requestError,
        'We could not delete this preference. Please try again.',
      );
      if (!stateRefreshed) {
        setError(errorMessage(requestError, 'We could not delete this preference. Please try again.'));
      }
    } finally {
      setDeletingPreferenceId(null);
    }
  };

  if (loadError) {
    const noActiveTerm = loadErrorStatus === 404;
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Link
          to="/student"
          className="inline-flex items-center gap-2 rounded text-sm font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Student home
        </Link>
        <section aria-labelledby="preferences-load-error-title" className="space-y-3">
          <h1
            ref={statusHeadingRef}
            id="preferences-load-error-title"
            tabIndex={-1}
            className="font-serif text-4xl font-semibold leading-tight text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
          >
            {noActiveTerm ? 'No active academic term' : 'Couldn’t load scheduling preferences'}
          </h1>
          <p role={noActiveTerm ? 'status' : 'alert'} className={`text-sm ${noActiveTerm ? 'text-gray-700' : 'text-red-700'}`}>
            {noActiveTerm
              ? 'Scheduling preferences will be available when an academic term is active.'
              : loadError}
          </p>
          {!noActiveTerm && <Button type="button" variant="secondary" onClick={retryLoading}>Try again</Button>}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      <header className="space-y-3">
        <Link
          to="/student"
          className="inline-flex items-center gap-2 rounded text-sm font-semibold text-indigo-700 transition hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Student home
        </Link>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1
              ref={deadlinePassed ? statusHeadingRef : undefined}
              tabIndex={deadlinePassed ? -1 : undefined}
              className={`font-serif text-4xl font-semibold leading-tight text-gray-950 ${deadlinePassed ? 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2' : ''}`}
            >
              {deadlinePassed ? 'Deadline has passed' : 'Scheduling preferences'}
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-6 text-gray-600">
              {deadlinePassed
                ? `The deadline for ${term.name} ${deadlineLabel ? `passed on ${deadlineLabel}` : 'has passed'}. You can no longer submit, edit, or delete preferences for this term.`
                : 'Tell your advisor which days, times and groups suit you. Course requirements and availability come first.'}
            </p>
            {deadlinePassed && (
              <button
                type="button"
                aria-expanded={submittedPreferencesVisible}
                aria-controls="submitted-preferences-panel"
                onClick={toggleSubmittedPreferences}
                className="mt-2 inline-flex text-sm font-semibold text-indigo-700 underline underline-offset-4 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                {submittedPreferencesVisible ? 'Hide existing preferences' : 'View existing preferences'}
              </button>
            )}
            {!deadlinePassed && deadlineLabel && (
              <p className="mt-2 flex items-center gap-2 text-sm font-medium text-gray-700">
                <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
                Submit by {deadlineLabel}
              </p>
            )}
          </div>
          {!deadlinePassed && (
            <Button type="button" icon={Plus} disabled={disabled || saving} onClick={openFreshComposer}>
              Add preference
            </Button>
          )}
        </div>
      </header>

      {!deadlinePassed && error && (
        <p role="alert" className="border-y border-red-200 py-3 text-sm text-red-700">{error}</p>
      )}
      {!deadlinePassed && notice && (
        <p role="status" className="border-y border-green-200 py-3 text-sm text-green-800">{notice}</p>
      )}

      {!deadlinePassed && composerOpen && !editingPreferenceId && (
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

      <div
        id="submitted-preferences-panel"
        ref={submittedPreferencesRef}
        hidden={deadlinePassed && !submittedPreferencesVisible}
      >
      {(!deadlinePassed || submittedPreferencesVisible) && (
      <section aria-labelledby="submitted-preferences-title" className="space-y-3">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2
            id="submitted-preferences-title"
            tabIndex={deadlinePassed ? -1 : undefined}
            className={`text-lg font-semibold text-gray-900 ${deadlinePassed ? 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500' : ''}`}
          >
            Submitted preferences
          </h2>
          {updatedAt && <p className="text-xs text-gray-500">Last updated {formatDeadline(updatedAt)}</p>}
        </div>

        {legacyNote && (
          <div className="border-y border-gray-200 py-3">
            <p className="text-sm font-semibold text-gray-700">Earlier note</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-gray-600">{legacyNote}</p>
          </div>
        )}

        {items.length === 0 ? (
          <div className="border-y border-gray-200 py-4">
            <p className="text-sm font-semibold text-gray-900">No preferences submitted</p>
            <p className="mt-1 text-sm text-gray-600">
              {deadlinePassed
                ? 'You did not submit any preferences before the deadline.'
                : 'Choose Add preference to submit your first one.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 border-y border-gray-200">
            {[...items]
              .sort((left, right) => left.priority - right.priority)
              .map((item) => (
                canEdit && editingPreferenceId === item.key ? (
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
                    deleteConfirmation={canEdit && deleteConfirmationId === item.key}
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
      )}
      </div>
    </div>
  );
}
