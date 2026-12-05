// Preview and apply up to 3 conflict-free, capacity-safe advising timetables (Oxford style, UI.md).
// Works on courses already in the draft, auto-filled mandatory + eligible courses, or advisor-picked subjects.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronRight, Loader2, Lock, RefreshCw, SlidersHorizontal,
} from 'lucide-react';
import { scheduleApi } from '../../api/scheduleApi';
import Dialog from '../ui/Dialog';
import Button from '../ui/OxfordButton';
import ScheduleGrid from '../ScheduleGrid';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { DAY_SHORT } from '../../constants/courseOfferings';
import { meetingTime } from '../../utils/slotChanges';
import { hoursLabel } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import '../ui/RecordTable.css';

const COMPONENTS = ['lecture', 'tutorial', 'lab'];

function formatIdleMinutes(minutes) {
  const total = Number(minutes || 0);
  if (total <= 0) return 'No gaps';
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m gaps`;
  if (hrs > 0) return `${hrs}h gaps`;
  return `${mins}m gaps`;
}

function lockKeyOf(slot) {
  return `${slot.courseId}:${slot.type}:${slot.sectionId}`;
}

export default function AutoScheduleDialog({
  open,
  student,
  termId,
  scheduleId,
  hasDraftCourses = false,
  initialMode = 'draft',
  onClose,
  onApplied,
}) {
  const defaultMode = initialMode === 'draft' && !hasDraftCourses ? 'auto_fill' : initialMode;
  const [courseMode, setCourseMode] = useState(defaultMode);
  const [selectedCourseIds, setSelectedCourseIds] = useState([]);
  const [lockedKeys, setLockedKeys] = useState([]);
  const [locksOpen, setLocksOpen] = useState(false);
  const [previewState, setPreviewState] = useState({ loading: true, data: null, error: '' });
  const [activeRank, setActiveRank] = useState(1);
  const [applyState, setApplyState] = useState({ saving: false, error: '', conflict: false });
  const abortRef = useRef(null);

  const runPreview = useCallback(async ({
    mode = courseMode,
    courseIds = selectedCourseIds,
    locks = lockedKeys,
  } = {}) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPreviewState((prev) => ({ ...prev, loading: true, error: '' }));
    setApplyState({ saving: false, error: '', conflict: false });

    const payload = {
      courseMode: mode,
      maxAlternatives: 3,
      ...(termId ? { termId } : {}),
      ...(scheduleId ? { scheduleId } : {}),
      ...(mode === 'selected_courses' ? { courseIds } : {}),
      ...(locks.length ? {
        lockedSlots: locks.map((key) => {
          const [courseId, type, sectionId] = key.split(':');
          return { courseId, type, sectionId };
        }),
      } : {}),
    };

    try {
      const data = await scheduleApi.previewAutoSchedule(student._id, payload, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setPreviewState({ loading: false, data, error: '' });
      setActiveRank(data.alternatives?.[0]?.rank || 1);
      // Pre-seed selectedCourseIds from mandatory + proposed courses the first time data arrives.
      setSelectedCourseIds((current) => {
        if (current.length) return current;
        const mandatoryIds = (data.availableCourses?.mandatory || []).map((c) => c.courseId);
        const proposedIds = (data.coursesToAdd || []).map((c) => c.courseId);
        return [...new Set([...mandatoryIds, ...proposedIds])];
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setPreviewState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage(error, 'Timetable alternatives could not be generated.'),
      }));
    }
  }, [courseMode, lockedKeys, scheduleId, selectedCourseIds, student._id, termId]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      runPreview({ mode: defaultMode, courseIds: [], locks: [] });
    }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
    // Run once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const { loading, data, error } = previewState;
  const alternatives = useMemo(() => data?.alternatives || [], [data?.alternatives]);
  const activeOption = useMemo(
    () => alternatives.find((alt) => alt.rank === activeRank) || alternatives[0] || null,
    [alternatives, activeRank],
  );
  const currentAssignedSlots = data?.currentAssignedSlots || [];
  const availableMandatory = data?.availableCourses?.mandatory || [];
  const availableEligible = data?.availableCourses?.eligible || [];
  const selectablePool = [...availableMandatory, ...availableEligible];

  const handleModeSwitch = (nextMode) => {
    if (nextMode === courseMode) return;
    setCourseMode(nextMode);
    if (nextMode !== 'selected_courses') {
      runPreview({ mode: nextMode, locks: lockedKeys });
    } else if (selectedCourseIds.length > 0) {
      runPreview({ mode: nextMode, courseIds: selectedCourseIds, locks: lockedKeys });
    }
  };

  const toggleLock = (slot) => {
    const key = lockKeyOf(slot);
    setLockedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const toggleLockAll = () => {
    const allKeys = currentAssignedSlots.map(lockKeyOf);
    setLockedKeys((prev) => (prev.length === allKeys.length ? [] : allKeys));
  };

  const toggleCourse = (courseId) => {
    setSelectedCourseIds((prev) => (
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    ));
  };

  const handleApply = async () => {
    if (!data || !activeOption) return;
    setApplyState({ saving: true, error: '', conflict: false });
    try {
      const response = await scheduleApi.applyAutoSchedule(student._id, {
        ...(termId ? { termId } : {}),
        ...(data.scheduleId ? { scheduleId: data.scheduleId } : {}),
        expectedDraftVersion: data.draftVersion,
        coursesToAdd: (data.coursesToAdd || []).map((c) => ({ courseId: c.courseId, source: c.source })),
        lockedSlots: lockedKeys.map((key) => {
          const [courseId, type, sectionId] = key.split(':');
          return { courseId, type, sectionId };
        }),
        assignments: activeOption.assignments.map((a) => ({
          courseId: a.courseId,
          sections: a.sections,
        })),
      });
      setApplyState({ saving: false, error: '', conflict: false });
      onApplied?.(response);
    } catch (requestError) {
      const status = requestError?.response?.status;
      setApplyState({
        saving: false,
        error: errorMessage(requestError, 'The timetable could not be applied.'),
        conflict: status === 409,
      });
    }
  };

  const allPrefItems = activeOption
    ? [
      ...(activeOption.metrics?.satisfiedPreferences || []),
      ...(activeOption.metrics?.unsatisfiedPreferences || []),
    ].sort((a, b) => a.priority - b.priority)
    : [];

  const chosenAddedHours = selectablePool
    .filter((c) => selectedCourseIds.includes(c.courseId))
    .reduce((sum, c) => sum + (c.creditHours || 0), 0);

  const busy = loading || applyState.saving;

  return (
    <Dialog
      open={open}
      appearance="record"
      size="2xl"
      title="Auto-generate timetable"
      description={`Propose conflict-free, capacity-safe draft options for ${student.fullName}${data?.term?.name ? ` · ${data.term.name}` : ''}.`}
      busy={applyState.saving}
      onClose={onClose}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 text-left">
            {applyState.error && (
              <p role="alert" className="text-sm font-semibold text-maroon">{applyState.error}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {applyState.conflict && (
              <Button
                variant="secondary"
                icon={RefreshCw}
                disabled={busy}
                onClick={() => runPreview()}
              >
                Refresh options
              </Button>
            )}
            <Button variant="secondary" disabled={applyState.saving} onClick={onClose}>
              Cancel
            </Button>
            <Button
              icon={Check}
              disabled={!activeOption || busy}
              loading={applyState.saving}
              loadingText="Applying…"
              onClick={handleApply}
            >
              {activeOption ? `Apply Option ${activeOption.rank}` : 'Apply timetable'}
            </Button>
          </div>
        </div>
      )}
    >
      {/* Controls bar: course mode + optional slot locks + regenerate */}
      <div className="space-y-4 border-b border-rule pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <fieldset className="flex flex-wrap items-center gap-2" disabled={busy}>
            <legend className="sr-only">Course selection scope</legend>
            {[
              { id: 'draft', label: 'Courses in draft', disabled: !hasDraftCourses },
              { id: 'auto_fill', label: 'Auto-fill courses', disabled: false },
              { id: 'selected_courses', label: 'Choose courses', disabled: selectablePool.length === 0 && !hasDraftCourses },
            ].map((tab) => {
              const selected = courseMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy || tab.disabled}
                  onClick={() => handleModeSwitch(tab.id)}
                  className={`min-h-9 rounded-sm border px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-rule bg-white text-ink hover:bg-indigo-50/50'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            {data?.credit && (
              <span className="text-sm text-muted tabular-nums">
                <strong className="font-semibold text-ink">{data.credit.projectedSelectedHours}</strong> of {data.credit.allowedHours} h
              </span>
            )}
            <Button
              size="sm"
              variant="secondary"
              icon={RefreshCw}
              loading={loading}
              loadingText="Generating…"
              disabled={applyState.saving || (courseMode === 'selected_courses' && !selectedCourseIds.length)}
              onClick={() => runPreview()}
            >
              Update options
            </Button>
          </div>
        </div>

        {/* Specific course picker when courseMode === 'selected_courses' */}
        {courseMode === 'selected_courses' && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <p className="font-semibold text-ink">Select courses to include</p>
              <p className="text-muted tabular-nums">
                {selectedCourseIds.length} selected · {hoursLabel(chosenAddedHours)} to add
              </p>
            </div>
            {selectablePool.length === 0 ? (
              <p className="text-sm text-muted">No additional offered mandatory or eligible courses are available to add.</p>
            ) : (
              <div className="record-table-surface max-h-48 overflow-auto border border-rule" role="region" aria-label="Courses available to add" tabIndex={0}>
                <table className="record-table">
                  <caption className="sr-only">Offered mandatory and eligible courses available to add</caption>
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="!text-center">Hours</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectablePool.map((course) => {
                      const checked = selectedCourseIds.includes(course.courseId);
                      return (
                        <tr key={course.courseId}>
                          <th scope="row" className="!font-normal">
                            <label className="flex cursor-pointer items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={busy}
                                onChange={() => toggleCourse(course.courseId)}
                                className="h-4 w-4 shrink-0 accent-indigo-600"
                              />
                              <span>
                                <span className="font-semibold text-ink">{course.code}</span>{' '}
                                <span className="text-ink">{course.name}</span>
                              </span>
                            </label>
                          </th>
                          <td className="text-sm text-muted">
                            {course.isMandatory ? 'Mandatory' : `Regular · Sem ${course.recommendedSemester ?? '—'}`}
                          </td>
                          <td className="!text-center tabular-nums">{course.creditHours}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Optional slot locks disclosure when the draft already has assigned slots */}
        {currentAssignedSlots.length > 0 && (
          <div className="border-t border-rule pt-3">
            <button
              type="button"
              aria-expanded={locksOpen}
              onClick={() => setLocksOpen((openNow) => !openNow)}
              className="flex items-center gap-2 text-sm font-semibold text-ink hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <ChevronRight aria-hidden="true" className={`h-4 w-4 text-muted transition-transform ${locksOpen ? 'rotate-90' : ''}`} />
              <Lock aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
              <span>Lock assigned slots</span>
              <span className="font-normal text-muted tabular-nums">
                ({lockedKeys.length} of {currentAssignedSlots.length} locked)
              </span>
            </button>
            {locksOpen && (
              <div className="mt-3 space-y-2.5 pl-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p className="text-muted">Locked slots stay fixed in every proposed option. Click Update options after changing locks.</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={toggleLockAll}
                    className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50"
                  >
                    {lockedKeys.length === currentAssignedSlots.length ? 'Unlock all' : 'Lock all assigned'}
                  </button>
                </div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {currentAssignedSlots.map((slot) => {
                    const key = lockKeyOf(slot);
                    const checked = lockedKeys.includes(key);
                    return (
                      <li key={key}>
                        <label className={`flex cursor-pointer items-start gap-2.5 rounded-sm border px-3 py-2 text-sm ${checked ? 'border-indigo-600 bg-indigo-50/70' : 'border-rule bg-white'}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={() => toggleLock(slot)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                          />
                          <span className="min-w-0">
                            <span className="font-semibold text-ink">{slot.courseCode}</span>{' '}
                            <span className="text-ink">{labelFor(COMPONENT_LABELS, slot.type)}</span>{' '}
                            <span className="text-muted">· {slot.displayLabel}</span>
                            {slot.meetings?.length > 0 && (
                              <span className="block text-xs text-muted tabular-nums">
                                {slot.meetings.map(meetingTime).join(', ')}
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Loading / error states */}
      {loading && !data && (
        <p role="status" className="flex items-center gap-2 py-8 text-muted">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
          Generating conflict-free timetable options…
        </p>
      )}

      {error && (
        <div role="alert" className="space-y-2 border-l-2 border-maroon pl-4">
          <p className="font-semibold text-maroon">{error}</p>
          <button
            type="button"
            onClick={() => runPreview()}
            className="text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Try again
          </button>
        </div>
      )}

      {/* Courses added / skipped summary (auto-fill or selected courses) */}
      {data && ((data.coursesToAdd || []).length > 0 || (data.skippedCourses || []).length > 0) && (
        <div className="space-y-1.5 text-sm">
          {(data.coursesToAdd || []).length > 0 && (
            <p className="text-ink">
              <span className="font-semibold">Courses to add:</span>{' '}
              {data.coursesToAdd.map((c) => `${c.courseCode} (${c.isMandatory ? 'mandatory' : 'regular'}, ${c.creditHours} h)`).join(', ')}.
            </p>
          )}
          {(data.skippedCourses || []).length > 0 && (
            <p className="text-muted">
              <span className="font-semibold text-ink">Not included:</span>{' '}
              {data.skippedCourses.map((c) => `${c.courseCode} — ${c.reason}`).join(' ')}
            </p>
          )}
        </div>
      )}

      {/* Diagnostics notice (partial fill, locked-slot clash, or search limit) */}
      {data && (data.diagnostics || []).length > 0 && (
        <div role="status" className="space-y-1.5 border-l-2 border-maroon bg-[#faf5f5] px-4 py-3 text-sm">
          <p className="font-semibold text-maroon">
            {data.completeFound ? 'Search limit reached' : 'Complete schedule could not be built for all slots'}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-ink">
            {data.diagnostics.map((diag, idx) => (
              <li key={`${diag.code}-${idx}`}>{diag.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Ranked alternatives comparison tabs + ScheduleGrid preview */}
      {data && alternatives.length > 0 && activeOption && (
        <div className="space-y-5">
          {/* Option selector tabs (Oxford sliding-underline style) */}
          <div className="overflow-x-auto">
            <div role="tablist" aria-label="Timetable alternatives" className="grid min-w-[28rem] auto-cols-fr grid-flow-col border-b border-rule">
              {alternatives.map((alt) => {
                const selected = alt.rank === activeOption.rank;
                const prefCount = alt.metrics?.applicablePreferenceCount || 0;
                const summaryParts = [
                  alt.isPartial ? `${alt.assignedCount}/${alt.requiredCount} slots (partial)` : 'All slots',
                  prefCount > 0 ? `${alt.metrics.satisfiedCount}/${prefCount} preferences` : null,
                  `${alt.metrics.campusDays} ${alt.metrics.campusDays === 1 ? 'day' : 'days'}`,
                  formatIdleMinutes(alt.metrics.totalIdleMinutes),
                ].filter(Boolean);
                return (
                  <button
                    key={alt.rank}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveRank(alt.rank)}
                    className={`border-b-2 px-3 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700'
                        : 'border-transparent text-muted hover:bg-indigo-50/30 hover:text-ink'
                    }`}
                  >
                    <span className="block text-sm font-semibold">Option {alt.rank}</span>
                    <span className="mt-0.5 block text-xs tabular-nums text-muted">
                      {summaryParts.join(' · ')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active option key metrics line */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-sm">
            <p className="text-ink tabular-nums">
              <span className="font-semibold">
                {activeOption.isPartial
                  ? `Partial timetable · ${activeOption.assignedCount} of ${activeOption.requiredCount} slots assigned`
                  : `Complete timetable · ${activeOption.assignedCount} of ${activeOption.requiredCount} slots assigned`}
              </span>
              {activeOption.metrics.activeDays?.length > 0 && (
                <span className="text-muted">
                  {' · '}Campus days: {activeOption.metrics.activeDays.map((d) => DAY_SHORT[d] || d).join(', ')}
                </span>
              )}
              <span className="text-muted"> · {formatIdleMinutes(activeOption.metrics.totalIdleMinutes)}</span>
            </p>
          </div>

          {/* Weekly timetable preview using the portal's shared ScheduleGrid */}
          <div
            className="overflow-x-auto border border-rule bg-white"
            role="region"
            aria-label={`Preview timetable for Option ${activeOption.rank}`}
            tabIndex={0}
          >
            <ScheduleGrid events={activeOption.events || []} compact fitToWidth />
          </div>

          {/* Ranked preferences match breakdown */}
          {allPrefItems.length > 0 && (
            <section aria-label="Student preferences matched" className="space-y-2 border-t border-rule pt-4">
              <h3 className="text-sm font-semibold text-ink">
                Student preferences ({activeOption.metrics.satisfiedCount} of {allPrefItems.length} matched)
              </h3>
              <ul className="divide-y divide-rule border-y border-rule text-sm">
                {allPrefItems.map((pref) => {
                  const met = pref.status === 'satisfied';
                  return (
                    <li key={pref.id} className="flex items-center justify-between gap-4 py-2">
                      <span className="text-ink">
                        <span className="mr-2 font-semibold text-muted tabular-nums">#{pref.priority}</span>
                        {pref.label}
                      </span>
                      <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${met ? 'text-emerald-800' : 'text-muted'}`}>
                        {met ? <><Check aria-hidden="true" className="h-4 w-4" />Matched</> : 'Not met'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Per-course slot breakdown */}
          <section aria-label="Proposed slots by course" className="space-y-2 border-t border-rule pt-4">
            <h3 className="text-sm font-semibold text-ink">Proposed slots by course</h3>
            <div className="record-table-surface overflow-x-auto border border-rule" role="region" aria-label="Proposed slots table" tabIndex={0}>
              <table className="record-table min-w-[36rem]">
                <caption className="sr-only">Proposed lecture, tutorial and lab sections for Option {activeOption.rank}</caption>
                <thead>
                  <tr>
                    <th scope="col">Course</th>
                    <th scope="col">Lecture</th>
                    <th scope="col">Tutorial</th>
                    <th scope="col">Lab</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOption.assignments.map((assignment) => {
                    const unassignedForCourse = (activeOption.unassignedComponents || [])
                      .filter((u) => u.courseId === assignment.courseId);
                    return (
                      <tr key={assignment.courseId}>
                        <th scope="row" className="!font-normal">
                          <span className="font-semibold text-ink">{assignment.courseCode}</span>
                          {assignment.courseName && <span className="block text-xs text-muted">{assignment.courseName}</span>}
                        </th>
                        {COMPONENTS.map((type) => {
                          const detail = assignment.sectionDetails?.[type];
                          const missing = unassignedForCourse.find((u) => u.componentType === type);
                          if (detail) {
                            return (
                              <td key={type} className="text-sm">
                                <span className="font-semibold text-ink">
                                  {detail.displayLabel}
                                  {detail.locked && <span className="ml-1 font-normal text-indigo-700">(locked)</span>}
                                </span>
                                {detail.meetings?.length > 0 && (
                                  <span className="block text-xs text-muted tabular-nums">
                                    {detail.meetings.map((m) => `${meetingTime(m)}${m.room ? ` · ${m.room}` : ''}`).join(', ')}
                                  </span>
                                )}
                              </td>
                            );
                          }
                          if (missing) {
                            return (
                              <td key={type} className="text-sm font-semibold text-maroon">
                                Unassigned
                                <span className="block text-xs font-normal text-muted">{missing.detail}</span>
                              </td>
                            );
                          }
                          return <td key={type} className="text-sm text-muted">—</td>;
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {data && !loading && alternatives.length === 0 && !error && (
        <div className="flex items-start gap-3 py-4 text-sm text-muted">
          <SlidersHorizontal aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>No valid timetable options could be generated with the current locks or courses. Adjust the locked slots or selected courses and click Update options.</p>
        </div>
      )}
    </Dialog>
  );
}
