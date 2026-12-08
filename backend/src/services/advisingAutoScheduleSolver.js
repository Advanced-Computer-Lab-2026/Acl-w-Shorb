/**
 * Advising timetable solver adapter built on shared `timetableSearch`, `advisingPreferenceScoring`,
 * and `advisingAutoCourseSelection`. Keeps public exports stable for callers and unit tests.
 */
import * as E from '../constants/index.js';
import { describeMeeting } from '../utils/timetable.js';
import { requiredMeetingCount, sectionLabel } from './courseOfferingRules.js';
import { DEFAULT_SEARCH_LIMITS, runTimetableSearch, sectionsOverlap } from './timetableSearch.js';
import {
  computeDraftFingerprint,
  describePreference,
  effectiveRemainingSeats,
  evaluateTimetableMetrics,
  localSectionPreferenceScore,
} from './advisingPreferenceScoring.js';
import { selectCoursesForAutoFill } from './advisingAutoCourseSelection.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

export {
  DEFAULT_SEARCH_LIMITS as DEFAULT_SOLVER_LIMITS,
  computeDraftFingerprint,
  describePreference,
  effectiveRemainingSeats,
  evaluateTimetableMetrics,
  selectCoursesForAutoFill,
};

function compareAdvisingCandidates(a, b) {
  return (b.assignedCount - a.assignedCount)
    || (b.mandatoryAssignedCount - a.mandatoryAssignedCount)
    || (b.metrics.preferenceScore - a.metrics.preferenceScore)
    || (b.metrics.satisfiedCount - a.metrics.satisfiedCount)
    || (a.metrics.campusDays - b.metrics.campusDays)
    || (a.metrics.totalIdleMinutes - b.metrics.totalIdleMinutes)
    || a.sectionKey.localeCompare(b.sectionKey);
}

/**
 * Proposes up to `maxAlternatives` conflict-free, capacity-safe timetables for an advising student.
 * Falls back to best-effort partial fill with root-cause diagnostics when no complete schedule exists.
 */
export function solveTimetableAlternatives({
  courses = [],
  sectionsByOffering = new Map(),
  preferences = [],
  lockedSlots = [],
  heldSectionIds = [],
  maxAlternatives = 3,
  limits = DEFAULT_SEARCH_LIMITS,
}) {
  const heldSet = heldSectionIds instanceof Set ? heldSectionIds : new Set((heldSectionIds || []).map(String));
  const sectionsMap = sectionsByOffering instanceof Map ? sectionsByOffering : new Map(Object.entries(sectionsByOffering || {}));
  const sortedPrefs = [...(preferences || [])].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  const targetIds = new Set(courses.map((c) => idOf(c.courseId ?? c._id ?? c.id)));
  const maxAlts = Math.max(1, Math.min(Number(maxAlternatives) || 3, 5));
  const lockByKey = new Map((lockedSlots || []).map((l) => [`${idOf(l.courseId)}:${l.type}`, idOf(l.sectionId)]));

  const diagnostics = [];
  const variables = [];
  courses.forEach((course) => {
    const courseId = idOf(course.courseId ?? course._id ?? course.id);
    const offeringSections = sectionsMap.get(idOf(course.offeringId ?? course.offering)) || [];
    COMPONENTS.forEach((componentType) => {
      if (requiredMeetingCount(course, componentType) <= 0) return;
      const key = `${courseId}:${componentType}`;
      variables.push({
        key,
        itemId: course.itemId ? idOf(course.itemId) : null,
        courseId,
        courseCode: course.courseCode || course.code,
        courseName: course.courseName || course.name || '',
        creditHours: Number(course.creditHours || 0),
        source: course.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory: Boolean(course.isMandatory),
        priority: course.isMandatory ? 1 : 0,
        tieKey: `${COMPONENTS.indexOf(componentType)}:${course.courseCode || course.code}`,
        componentType,
        lockedSectionId: lockByKey.get(key) || null,
        allSections: offeringSections.filter((s) => s.type === componentType),
        domain: [],
        blockedReason: null,
        blockedDetail: null,
      });
    });
  });

  // 1. Validate locked slots and detect locked-slot clashes up front.
  const lockedPlaced = [];
  let lockedFatal = false;
  variables.filter((v) => v.lockedSectionId).forEach((v) => {
    const sec = v.allSections.find((s) => idOf(s) === v.lockedSectionId);
    const fail = (code, message) => {
      lockedFatal = true;
      diagnostics.push({ code, courseId: v.courseId, courseCode: v.courseCode, componentType: v.componentType, sectionId: v.lockedSectionId, message });
    };
    if (!sec) return fail('locked_slot_invalid', `Locked ${v.courseCode} ${v.componentType} slot is no longer part of this term's published offering.`);
    if (effectiveRemainingSeats(sec, heldSet) <= 0) return fail('locked_slot_full', `Locked ${sectionLabel(sec, v.courseCode)} has no available seats remaining.`);
    const hitEntry = lockedPlaced.find((e) => sectionsOverlap(e.section, sec));
    if (hitEntry) {
      const hit = sectionsOverlap(hitEntry.section, sec);
      return fail('locked_slot_clash', `Locked ${sectionLabel(sec, v.courseCode)} clashes with locked ${sectionLabel(hitEntry.v.sectionLabel, hitEntry.v.courseCode)} on ${describeMeeting(hit)}. Unlock one of them to continue.`);
    }
    v.domain = [sec];
    lockedPlaced.push({ v: { ...v, sectionLabel: sec }, section: sec });
    return undefined;
  });
  if (lockedFatal) return { completeFound: false, searchIncomplete: false, diagnostics, alternatives: [] };

  // 2. Build domains for unlocked variables with exact root-cause diagnostics when empty.
  const blocked = [];
  variables.filter((v) => !v.lockedSectionId).forEach((v) => {
    const recordBlock = (code, message) => {
      v.blockedReason = code;
      v.blockedDetail = message;
      diagnostics.push({ code, courseId: v.courseId, courseCode: v.courseCode, componentType: v.componentType, message });
      blocked.push(v);
    };
    if (!v.allSections.length) return recordBlock('no_sections_offered', `${v.courseCode} has no ${v.componentType} sections offered this term.`);
    const withSeats = v.allSections.filter((s) => effectiveRemainingSeats(s, heldSet) > 0);
    if (!withSeats.length) return recordBlock('capacity_full', `All ${v.courseCode} ${v.componentType} sections are currently full.`);

    let firstLockHit = null;
    const compatible = withSeats.filter((sec) => {
      const hit = lockedPlaced.find((e) => sectionsOverlap(e.section, sec));
      if (hit && !firstLockHit) firstLockHit = { label: sectionLabel(hit.section, hit.v.courseCode), meeting: sectionsOverlap(hit.section, sec) };
      return !hit;
    });
    if (!compatible.length) {
      return recordBlock(
        'locked_slot_clash',
        firstLockHit
          ? `Every available ${v.courseCode} ${v.componentType} slot clashes with locked ${firstLockHit.label} (${describeMeeting(firstLockHit.meeting)}).`
          : `Every available ${v.courseCode} ${v.componentType} slot clashes with a locked slot.`,
      );
    }

    v.domain = compatible
      .map((section) => ({ section, s: localSectionPreferenceScore(v.courseId, v.componentType, section, sortedPrefs, heldSet) }))
      .sort((a, b) => (b.s - a.s) || (Number(a.section.groupNumber || 0) - Number(b.section.groupNumber || 0)) || idOf(a.section).localeCompare(idOf(b.section)))
      .map((entry) => entry.section);
    return undefined;
  });

  const materialize = (placementMap, rank) => {
    const placedSlots = [];
    const unassignedComponents = [];
    variables.forEach((v) => {
      const sec = placementMap.get(v.key) || null;
      if (sec) {
        placedSlots.push({ courseId: v.courseId, courseCode: v.courseCode, componentType: v.componentType, section: sec });
      } else {
        const sample = v.domain[0];
        const blocking = sample ? placedSlots.find((p) => sectionsOverlap(p.section, sample)) : null;
        unassignedComponents.push({
          courseId: v.courseId,
          courseCode: v.courseCode,
          componentType: v.componentType,
          reason: v.blockedReason || 'timetable_clash',
          detail: v.blockedDetail || (blocking
            ? `Every available ${v.courseCode} ${v.componentType} clashes with assigned slots (e.g. ${sectionLabel(blocking.section, blocking.courseCode)}).`
            : `No conflict-free ${v.courseCode} ${v.componentType} slot could be placed with the remaining courses.`),
        });
      }
    });
    return {
      rank,
      isPartial: unassignedComponents.length > 0,
      assignedCount: placedSlots.length,
      requiredCount: variables.length,
      metrics: evaluateTimetableMetrics(placedSlots, sortedPrefs, targetIds),
      unassignedComponents,
      assignments: courses.map((c) => {
        const cid = idOf(c.courseId ?? c._id ?? c.id);
        const sectionObjects = Object.fromEntries(COMPONENTS.map((t) => [t, placementMap.get(`${cid}:${t}`) || null]));
        return {
          itemId: c.itemId ? idOf(c.itemId) : null,
          courseId: cid,
          courseCode: c.courseCode || c.code,
          courseName: c.courseName || c.name || '',
          creditHours: Number(c.creditHours || 0),
          source: c.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
          isMandatory: Boolean(c.isMandatory),
          sections: Object.fromEntries(COMPONENTS.map((t) => [t, sectionObjects[t] ? idOf(sectionObjects[t]) : null])),
          sectionObjects,
        };
      }),
    };
  };

  if (!variables.length) {
    return { completeFound: true, searchIncomplete: false, diagnostics: [], alternatives: [materialize(new Map(), 1)] };
  }

  const initialPlacement = new Map(lockedPlaced.map((e) => [e.v.key, e.section]));
  const result = runTimetableSearch({
    variables: variables.filter((v) => !v.lockedSectionId && v.domain.length > 0),
    fixedSections: lockedPlaced.map((e) => e.section),
    initialPlacement,
    allowPartial: true,
    skipComplete: blocked.length > 0,
    maxAlternatives: maxAlts,
    limits,
    compareCandidate: compareAdvisingCandidates,
    evaluatePlacement: (map) => {
      const placed = [];
      let mandatoryAssignedCount = 0;
      variables.forEach((v) => {
        const sec = map.get(v.key);
        if (!sec) return;
        if (v.isMandatory) mandatoryAssignedCount += 1;
        placed.push({ courseId: v.courseId, courseCode: v.courseCode, componentType: v.componentType, section: sec });
      });
      return {
        assignedCount: placed.length,
        mandatoryAssignedCount,
        metrics: evaluateTimetableMetrics(placed, sortedPrefs, targetIds),
      };
    },
  });

  if (!result.completeFound && blocked.length === 0) {
    const dc = result.deepestConflictVar;
    diagnostics.push({
      code: result.searchIncomplete ? 'search_limit_reached' : 'timetable_clash',
      ...(dc ? { courseId: dc.courseId, courseCode: dc.courseCode, componentType: dc.componentType } : {}),
      message: result.searchIncomplete
        ? 'No complete timetable was found before the search limit was reached. Showing best-effort partial options; lock a few slots or adjust courses to narrow the search.'
        : dc
          ? `No complete conflict-free combination exists across all selected courses (${dc.courseCode} ${dc.componentType} could not fit without clashing). Showing best-effort partial options.`
          : 'No complete conflict-free combination exists for the selected courses. Showing best-effort partial options.',
    });
  } else if (result.searchIncomplete && !diagnostics.some((d) => d.code === 'search_limit_reached')) {
    diagnostics.push({
      code: 'search_limit_reached',
      message: 'The search reached its exploration limit; showing the best timetables found so far. Lock preferred slots to narrow the search.',
    });
  }

  return {
    completeFound: result.completeFound,
    searchIncomplete: result.searchIncomplete,
    diagnostics,
    alternatives: result.candidates.map((c, idx) => materialize(c.placement, idx + 1)),
  };
}
