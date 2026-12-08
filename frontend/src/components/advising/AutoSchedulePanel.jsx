// Full-width inline auto-schedule workspace inside the advising Schedule tab (Oxford style, UI.md).
// Opens with only draft courses checked and manually assigned slots locked; schedules are generated
// only when the advisor/coordinator presses "Generate schedule".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, CalendarRange, Check, ChevronRight, Loader2, Lock, RefreshCw, SlidersHorizontal,
} from 'lucide-react';
import { scheduleApi } from '../../api/scheduleApi';
import Button from '../ui/OxfordButton';
import { textLinkClass } from '../ui/oxford';
import { RecordRow, RecordSheet, RecordWideRow } from '../requests/RequestReview';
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
  return hrs > 0 ? `${hrs}h gaps` : `${mins}m gaps`;
}

const lockKeyOf = (slot) => `${slot.courseId}:${slot.type}:${slot.sectionId}`;

export default function AutoSchedulePanel({
  student,
  termId,
  scheduleId,
  onClose,
  onApplied,
}) {
  const [setupState, setSetupState] = useState({ loading: true, data: null, error: '' });
  const [addedCourseIds, setAddedCourseIds] = useState([]);
  const [removedDraftCourseIds, setRemovedDraftCourseIds] = useState([]);
  const [lockedKeys, setLockedKeys] = useState([]);
  const [locksOpen, setLocksOpen] = useState(false);
  const [slotsTableOpen, setSlotsTableOpen] = useState(false);

  const [genState, setGenState] = useState({ loading: false, data: null, error: '' });
  const [activeRank, setActiveRank] = useState(1);
  const [applyState, setApplyState] = useState({ saving: false, error: '', conflict: false });
  const abortRef = useRef(null);

  const loadSetup = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSetupState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const data = await scheduleApi.previewAutoSchedule(student._id, {
        solve: false,
        ...(termId ? { termId } : {}),
        ...(scheduleId ? { scheduleId } : {}),
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setSetupState({ loading: false, data, error: '' });
      setAddedCourseIds([]);
      setRemovedDraftCourseIds([]);
      // Automatically lock every slot that was already chosen manually in the draft.
      setLockedKeys((data.currentAssignedSlots || []).map(lockKeyOf));
    } catch (error) {
      if (controller.signal.aborted) return;
      setSetupState({
        loading: false,
        data: null,
        error: errorMessage(error, 'Could not load the student\'s courses and draft slots.'),
      });
    }
  }, [scheduleId, student._id, termId]);

  useEffect(() => {
    const timer = setTimeout(() => { loadSetup(); }, 0);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadSetup]);

  const baseData = genState.data || setupState.data;
  const draftCourses = useMemo(() => baseData?.draftCourses || [], [baseData?.draftCourses]);
  const availableMandatory = useMemo(() => baseData?.availableCourses?.mandatory || [], [baseData?.availableCourses?.mandatory]);
  const availableEligible = useMemo(() => baseData?.availableCourses?.eligible || [], [baseData?.availableCourses?.eligible]);
  const selectablePool = useMemo(() => [...availableMandatory, ...availableEligible], [availableMandatory, availableEligible]);
  const currentAssignedSlots = useMemo(() => baseData?.currentAssignedSlots || [], [baseData?.currentAssignedSlots]);

  const keptDraftCourses = useMemo(
    () => draftCourses.filter((c) => !removedDraftCourseIds.includes(c.courseId)),
    [draftCourses, removedDraftCourseIds],
  );
  const activeAssignedSlots = useMemo(
    () => currentAssignedSlots.filter((s) => !removedDraftCourseIds.includes(s.courseId)),
    [currentAssignedSlots, removedDraftCourseIds],
  );
  const effectiveLockedKeys = useMemo(
    () => lockedKeys.filter((k) => !removedDraftCourseIds.includes(k.split(':')[0])),
    [lockedKeys, removedDraftCourseIds],
  );
  const allSelectedCourseIds = useMemo(
    () => [...keptDraftCourses.map((c) => c.courseId), ...addedCourseIds],
    [keptDraftCourses, addedCourseIds],
  );
  const selectedHours = useMemo(() => {
    const draftHrs = keptDraftCourses.reduce((sum, c) => sum + Number(c.creditHours || 0), 0);
    const addedHrs = selectablePool
      .filter((c) => addedCourseIds.includes(c.courseId))
      .reduce((sum, c) => sum + Number(c.creditHours || 0), 0);
    return draftHrs + addedHrs;
  }, [addedCourseIds, keptDraftCourses, selectablePool]);
  const allowedHours = baseData?.credit?.allowedHours ?? null;
  const overAllowance = allowedHours != null && selectedHours > allowedHours;

  const alternatives = useMemo(() => genState.data?.alternatives || [], [genState.data?.alternatives]);
  const activeOption = useMemo(
    () => alternatives.find((alt) => alt.rank === activeRank) || alternatives[0] || null,
    [alternatives, activeRank],
  );

  const allCoursesSelected = removedDraftCourseIds.length === 0
    && selectablePool.every((c) => addedCourseIds.includes(c.courseId));

  const toggleDraftCourse = (courseId) => {
    setRemovedDraftCourseIds((prev) => (
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    ));
  };

  const toggleCourse = (courseId) => {
    setAddedCourseIds((prev) => (
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    ));
  };

  const handleSelectAll = () => {
    if (allCoursesSelected) {
      setAddedCourseIds([]);
      setRemovedDraftCourseIds([]);
    } else {
      setRemovedDraftCourseIds([]);
      setAddedCourseIds(selectablePool.map((c) => c.courseId));
    }
  };

  const toggleLock = (slot) => {
    const key = lockKeyOf(slot);
    setLockedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const toggleLockAll = () => {
    const allKeys = activeAssignedSlots.map(lockKeyOf);
    const allLocked = allKeys.length > 0 && allKeys.every((k) => effectiveLockedKeys.includes(k));
    setLockedKeys(allLocked ? [] : allKeys);
  };

  const handleGenerate = async () => {
    if (!allSelectedCourseIds.length) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenState((prev) => ({ ...prev, loading: true, error: '' }));
    setApplyState({ saving: false, error: '', conflict: false });

    const useSelectedMode = addedCourseIds.length > 0 || !keptDraftCourses.length;
    const payload = {
      solve: true,
      courseMode: useSelectedMode ? 'selected_courses' : 'draft',
      maxAlternatives: 3,
      ...(termId ? { termId } : {}),
      ...(scheduleId ? { scheduleId } : {}),
      ...(useSelectedMode ? { courseIds: allSelectedCourseIds } : {}),
      ...(removedDraftCourseIds.length ? { removeCourseIds: removedDraftCourseIds } : {}),
      ...(effectiveLockedKeys.length ? {
        lockedSlots: effectiveLockedKeys.map((key) => {
          const [courseId, type, sectionId] = key.split(':');
          return { courseId, type, sectionId };
        }),
      } : {}),
    };

    try {
      const data = await scheduleApi.previewAutoSchedule(student._id, payload, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setGenState({ loading: false, data, error: '' });
      setActiveRank(data.alternatives?.[0]?.rank || 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      setGenState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage(error, 'Schedules could not be generated.'),
      }));
    }
  };

  const handleApply = async () => {
    if (!genState.data || !activeOption) return;
    setApplyState({ saving: true, error: '', conflict: false });
    try {
      const response = await scheduleApi.applyAutoSchedule(student._id, {
        ...(termId ? { termId } : {}),
        ...(genState.data.scheduleId ? { scheduleId: genState.data.scheduleId } : {}),
        expectedDraftVersion: genState.data.draftVersion,
        coursesToAdd: (genState.data.coursesToAdd || []).map((c) => ({ courseId: c.courseId, source: c.source })),
        coursesToRemove: (genState.data.coursesToRemove || []).map((c) => ({ courseId: c.courseId })),
        lockedSlots: effectiveLockedKeys.map((key) => {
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
      setApplyState({
        saving: false,
        error: errorMessage(requestError, 'The timetable could not be applied.'),
        conflict: requestError?.response?.status === 409,
      });
    }
  };

  const allPrefItems = activeOption
    ? [
      ...(activeOption.metrics?.satisfiedPreferences || []),
      ...(activeOption.metrics?.unsatisfiedPreferences || []),
    ].sort((a, b) => a.priority - b.priority)
    : [];

  const busy = setupState.loading || genState.loading || applyState.saving;

  return (
    <section aria-label="Auto-generate timetable" className="space-y-6">
      <header className="space-y-2">
        <button
          type="button"
          disabled={applyState.saving}
          onClick={onClose}
          className={`${textLinkClass} !min-h-0`}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to manual editing
        </button>
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">Auto-generate timetable</h2>
          <p className="mt-1 text-sm text-muted">
            Choose courses for {student.fullName}
            {baseData?.term?.name ? ` · ${baseData.term.name}` : ''}, adjust any locked slots, then press Generate schedule to preview up to three conflict-free options.
          </p>
        </div>
      </header>

      {setupState.loading && !baseData ? (
        <p role="status" className="flex items-center gap-2 py-6 text-muted">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
          Loading courses and draft slots…
        </p>
      ) : setupState.error && !baseData ? (
        <div role="alert" className="space-y-2 border-l-2 border-maroon pl-4">
          <p className="font-semibold text-maroon">{setupState.error}</p>
          <button type="button" onClick={loadSetup} className={`${textLinkClass} !min-h-0`}>Try again</button>
        </div>
      ) : (
        <RecordSheet alignTop>
          <RecordRow label="Choose courses">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm tabular-nums text-muted">
                <strong className={`font-semibold ${overAllowance ? 'text-maroon' : 'text-ink'}`}>
                  {selectedHours}
                </strong>
                {allowedHours != null ? ` of ${allowedHours} h` : ' h'}
                {' · '}
                {allSelectedCourseIds.length} {allSelectedCourseIds.length === 1 ? 'course' : 'courses'} selected
                {addedCourseIds.length > 0 && ` · ${hoursLabel(selectablePool.filter((c) => addedCourseIds.includes(c.courseId)).reduce((s, c) => s + Number(c.creditHours || 0), 0))} to add`}
                {removedDraftCourseIds.length > 0 && ` · ${removedDraftCourseIds.length} to remove`}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {(selectablePool.length > 0 || removedDraftCourseIds.length > 0) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={handleSelectAll}
                  >
                    {allCoursesSelected ? 'Reset to draft' : 'Select all'}
                  </Button>
                )}
                <Button
                  size="sm"
                  icon={CalendarRange}
                  loading={genState.loading}
                  loadingText="Generating…"
                  disabled={applyState.saving || setupState.loading || !allSelectedCourseIds.length}
                  onClick={handleGenerate}
                >
                  Generate schedule
                </Button>
              </div>
            </div>

            {!draftCourses.length && !selectablePool.length ? (
              <p className="text-sm text-muted">No courses are in the draft or available to add for this term.</p>
            ) : (
              <div className="record-table-surface max-h-72 overflow-auto border border-rule" role="region" aria-label="Courses to include in timetable generation" tabIndex={0}>
                <table className="record-table">
                  <caption className="sr-only">Courses already in the draft and additional offered mandatory or eligible courses</caption>
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="!text-center">Hours</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draftCourses.map((course) => {
                      const canRemove = course.removable ?? (!course.isMandatory && course.source === 'eligible');
                      const removed = removedDraftCourseIds.includes(course.courseId);
                      return (
                        <tr key={`draft-${course.courseId}`} className={removed ? 'opacity-65' : 'bg-indigo-50/40'}>
                          <th scope="row" className="!font-normal">
                            <label className={`flex items-center gap-2.5 ${canRemove ? 'cursor-pointer' : ''}`}>
                              <input
                                type="checkbox"
                                checked={!removed}
                                disabled={!canRemove || busy}
                                onChange={() => toggleDraftCourse(course.courseId)}
                                className="h-4 w-4 shrink-0 accent-indigo-600"
                              />
                              <span>
                                <span className="font-semibold text-ink">{course.code}</span>{' '}
                                <span className="text-ink">{course.name}</span>
                              </span>
                            </label>
                          </th>
                          <td className={`text-sm ${removed ? 'font-semibold text-maroon' : 'text-muted'}`}>
                            {removed
                              ? 'Will be removed from draft'
                              : (course.isMandatory ? 'Mandatory · in draft' : 'In draft')}
                          </td>
                          <td className="!text-center tabular-nums">{course.creditHours}</td>
                        </tr>
                      );
                    })}
                    {selectablePool.map((course) => {
                      const checked = addedCourseIds.includes(course.courseId);
                      return (
                        <tr key={course.courseId} className={checked ? 'bg-indigo-50/30' : undefined}>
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

            {activeAssignedSlots.length > 0 && (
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
                    ({effectiveLockedKeys.length} of {activeAssignedSlots.length} locked)
                  </span>
                </button>
                {locksOpen && (
                  <div className="mt-3 space-y-2.5 pl-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <p className="text-muted">Manually assigned slots are locked by default. Unlock any slot to let the generator move it.</p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={toggleLockAll}
                        className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50"
                      >
                        {effectiveLockedKeys.length === activeAssignedSlots.length ? 'Unlock all' : 'Lock all assigned'}
                      </button>
                    </div>
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {activeAssignedSlots.map((slot) => {
                        const key = lockKeyOf(slot);
                        const checked = effectiveLockedKeys.includes(key);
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
          </RecordRow>

          {allPrefItems.length > 0 && activeOption && (
            <RecordRow label="Preferences">
              <p className="text-sm text-muted tabular-nums">
                <strong className="font-semibold text-ink">{activeOption.metrics.satisfiedCount} of {allPrefItems.length}</strong> matched by Option {activeOption.rank}
              </p>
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
            </RecordRow>
          )}

          <RecordWideRow label="Proposed timetables">
            {!genState.data && !genState.loading && !genState.error && (
              <p className="py-2 text-sm text-muted">
                {allSelectedCourseIds.length > 0
                  ? 'Review your selected courses and locked slots above, then press Generate schedule to preview conflict-free timetables.'
                  : 'Select at least one course above, then press Generate schedule.'}
              </p>
            )}

            {genState.loading && (
              <p role="status" className="flex items-center gap-2 py-6 text-muted">
                <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                Generating conflict-free timetable options…
              </p>
            )}

            {genState.error && (
              <div role="alert" className="space-y-2 border-l-2 border-maroon pl-4">
                <p className="font-semibold text-maroon">{genState.error}</p>
                <button type="button" onClick={handleGenerate} className={`${textLinkClass} !min-h-0`}>Try again</button>
              </div>
            )}

            {genState.data && (genState.data.diagnostics || []).length > 0 && (
              <div role="status" className="space-y-1.5 border-l-2 border-maroon bg-[#faf5f5] px-4 py-3 text-sm">
                <p className="font-semibold text-maroon">
                  {genState.data.completeFound ? 'Search limit reached' : 'Complete schedule could not be built for all slots'}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-ink">
                  {genState.data.diagnostics.map((diag, idx) => <li key={`${diag.code}-${idx}`}>{diag.message}</li>)}
                </ul>
              </div>
            )}

            {genState.data && alternatives.length > 0 && activeOption && (
              <div className="space-y-5">
                <div className="overflow-x-auto">
                  <div role="tablist" aria-label="Timetable alternatives" className="grid min-w-[30rem] auto-cols-fr grid-flow-col border-b border-rule">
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
                          <span className="mt-0.5 block text-xs tabular-nums text-muted">{summaryParts.join(' · ')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-sm text-ink tabular-nums">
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

                <div className="overflow-x-auto border border-rule bg-white" role="region" aria-label={`Preview timetable for Option ${activeOption.rank}`} tabIndex={0}>
                  <ScheduleGrid events={activeOption.events || []} />
                </div>

                <div className="space-y-3 border-t border-rule pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={slotsTableOpen}
                      onClick={() => setSlotsTableOpen((openNow) => !openNow)}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      <ChevronRight aria-hidden="true" className={`h-4 w-4 transition-transform ${slotsTableOpen ? 'rotate-90' : ''}`} />
                      {slotsTableOpen ? 'Hide proposed slots by course' : 'Show proposed slots by course'}
                    </button>
                    <span className="text-xs text-muted tabular-nums">
                      {activeOption.assignments.length} {activeOption.assignments.length === 1 ? 'course' : 'courses'}
                      {(activeOption.unassignedComponents || []).length > 0 && (
                        <span className="font-semibold text-maroon">
                          {' · '}{activeOption.unassignedComponents.length} unassigned
                        </span>
                      )}
                    </span>
                  </div>
                  {slotsTableOpen && (
                    <div className="record-table-surface overflow-x-auto border border-rule" role="region" aria-label="Proposed slots table" tabIndex={0}>
                      <table className="record-table min-w-[40rem]">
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
                            const unassigned = (activeOption.unassignedComponents || []).filter((u) => u.courseId === assignment.courseId);
                            return (
                              <tr key={assignment.courseId}>
                                <th scope="row" className="!font-normal">
                                  <span className="font-semibold text-ink">{assignment.courseCode}</span>
                                  {assignment.courseName && <span className="block text-xs text-muted">{assignment.courseName}</span>}
                                </th>
                                {COMPONENTS.map((type) => {
                                  const detail = assignment.sectionDetails?.[type];
                                  const missing = unassigned.find((u) => u.componentType === type);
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
                  )}
                </div>
              </div>
            )}

            {genState.data && !genState.loading && alternatives.length === 0 && !genState.error && (
              <div className="flex items-start gap-3 py-4 text-sm text-muted">
                <SlidersHorizontal aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <p>No valid timetable options could be generated with the current locks or courses. Adjust the locked slots or courses above and press Generate schedule.</p>
              </div>
            )}
          </RecordWideRow>
        </RecordSheet>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={applyState.saving} onClick={onClose}>
            Cancel
          </Button>
          {applyState.error && <p role="alert" className="text-sm font-semibold text-maroon">{applyState.error}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {applyState.conflict && (
            <Button variant="secondary" icon={RefreshCw} disabled={busy} onClick={handleGenerate}>
              Regenerate options
            </Button>
          )}
          {activeOption && (
            <Button
              icon={Check}
              disabled={busy}
              loading={applyState.saving}
              loadingText="Applying…"
              onClick={handleApply}
            >
              Apply Option {activeOption.rank}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
