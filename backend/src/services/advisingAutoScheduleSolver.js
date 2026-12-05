/**
 * Pure deterministic solver and preference scorer for automatic advising timetable creation.
 * No database access here so every rule can be unit-tested in isolation and reused by both
 * preview and apply flows.
 */
import * as E from '../constants/index.js';
import { minutesToHHmm } from '../models/_shared.js';
import { describeMeeting, meetingsOverlap } from '../utils/timetable.js';
import { requiredMeetingCount, sectionLabel } from './courseOfferingRules.js';
import {
  BACHELOR_COMPANION_LIMITS,
  isHumanities,
  liveItems,
  sumHours,
} from './advisingRules.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const DAY_ORDER = E.WEEK_DAYS;
const DAY_NAMES = Object.freeze({
  SAT: 'Saturday',
  SUN: 'Sunday',
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
});
const COMPONENT_LABELS = Object.freeze({
  lecture: 'Lecture',
  tutorial: 'Tutorial',
  lab: 'Lab',
});
const COURSE_TYPE_PRIORITY = Object.freeze({
  [E.COURSE_TYPES.CORE]: 0,
  [E.COURSE_TYPES.HUMA]: 1,
  [E.COURSE_TYPES.ELECTIVE]: 2,
});

export const DEFAULT_SOLVER_LIMITS = Object.freeze({
  maxNodes: 15_000,
  maxCandidates: 60,
  maxPartialNodes: 10_000,
});

const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

/**
 * Deterministic fingerprint of the student's current open draft so `apply` can detect concurrent
 * edits between preview and commit. Returns `'none'` when no draft exists yet.
 */
export function computeDraftFingerprint(schedule) {
  if (!schedule) return 'none';
  const items = liveItems(schedule)
    .map((item) => ({
      id: idOf(item._id),
      course: idOf(item.course),
      source: item.source || '',
      sections: {
        lecture: idOf(item.sections?.lecture),
        tutorial: idOf(item.sections?.tutorial),
        lab: idOf(item.sections?.lab),
      },
    }))
    .sort((a, b) => a.course.localeCompare(b.course) || a.id.localeCompare(b.id));

  return JSON.stringify({
    id: idOf(schedule._id),
    state: schedule.state || '',
    revision: Number(schedule.revision || 1),
    approvedExtraHours: Number(schedule.credit?.approvedExtraHours || 0),
    updatedAt: schedule.updatedAt ? new Date(schedule.updatedAt).toISOString() : '',
    items,
  });
}

/**
 * Effective remaining seats for this student in `section`.
 * Advising drafts reserve seats immediately, so a section already held by this student's own
 * draft keeps that 1 seat available for them even when `assignedCount === capacity`.
 */
export function effectiveRemainingSeats(section, heldSectionIds = new Set()) {
  const held = heldSectionIds instanceof Set ? heldSectionIds : new Set([...heldSectionIds].map(String));
  const base = Math.max(0, Number(section?.capacity || 0) - Number(section?.assignedCount || 0));
  return base + (held.has(idOf(section)) ? 1 : 0);
}

/**
 * Auto-selects courses to add to an advising draft:
 *   1. Offered mandatory courses first (in `mandatory` priority order: lowest semester first).
 *   2. Eligible courses up to the allowed credit hours, ordered by recommendedSemester,
 *      core -> huma -> elective, student `preferred_group` interest, then course code.
 * Never removes existing draft items and never adds a bachelor project automatically.
 */
export function selectCoursesForAutoFill({
  mandatory = [],
  eligible = [],
  existingItems = [],
  offeredCourseIds = new Set(),
  allowance = null,
  approvedExtraHours = 0,
  isProbation = false,
  hasBachelorProject = false,
  existingCompanionCourses = [],
  companionLimits = BACHELOR_COMPANION_LIMITS,
  preferences = [],
  targetCredits = null,
  maxCourses = null,
}) {
  const offered = offeredCourseIds instanceof Set
    ? offeredCourseIds
    : new Set([...offeredCourseIds].map(String));
  const inDraft = new Set(
    (existingItems || [])
      .filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED)
      .map((item) => idOf(item.course)),
  );
  const effectiveExtra = isProbation ? 0 : Number(approvedExtraHours || 0);
  const allowedHours = allowance == null ? null : Number(allowance) + effectiveExtra;
  const creditCap = targetCredits != null && allowedHours != null
    ? Math.min(allowedHours, Number(targetCredits))
    : allowedHours;

  let currentHours = sumHours(
    (existingItems || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED),
  );
  const companionList = [...existingCompanionCourses];
  const coursesToAdd = [];
  const skippedCourses = [];

  const fitsCompanionLimits = (course) => {
    if (!hasBachelorProject) return { ok: true };
    if (isProbation) {
      return { ok: false, reason: 'Probation students cannot take companion courses with the bachelor project.' };
    }
    const next = [...companionList, course];
    const huma = next.filter(isHumanities);
    const core = next.filter((c) => !isHumanities(c));
    if (next.length > companionLimits.maxTotal) {
      return { ok: false, reason: `Exceeds bachelor project companion limit (${companionLimits.maxTotal} courses).` };
    }
    if (core.length > companionLimits.maxCore) {
      return { ok: false, reason: `Exceeds bachelor project core companion limit (${companionLimits.maxCore}).` };
    }
    if (huma.length > companionLimits.maxHumanities) {
      return { ok: false, reason: `Exceeds bachelor project humanities companion limit (${companionLimits.maxHumanities}).` };
    }
    return { ok: true };
  };

  const reachedMaxCourses = () => (
    maxCourses != null && (inDraft.size + coursesToAdd.length) >= Number(maxCourses)
  );

  // 1. Mandatory courses first (Req 63).
  let missedOfferedMandatory = false;
  mandatory.forEach((candidate) => {
    const courseId = idOf(candidate.courseId ?? candidate.course ?? candidate.id);
    const code = candidate.courseCode || candidate.code;
    const name = candidate.courseName || candidate.name || '';
    const creditHours = Number(candidate.creditHours || 0);

    if (inDraft.has(courseId)) return;
    if (!offered.has(courseId)) {
      skippedCourses.push({
        courseId,
        courseCode: code,
        courseName: name,
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
        reason: 'No published offering this term.',
      });
      return;
    }

    const companionCheck = fitsCompanionLimits(candidate);
    if (!companionCheck.ok) {
      missedOfferedMandatory = true;
      skippedCourses.push({
        courseId,
        courseCode: code,
        courseName: name,
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
        reason: companionCheck.reason,
      });
      return;
    }

    if (!hasBachelorProject && allowedHours != null && currentHours + creditHours > allowedHours) {
      missedOfferedMandatory = true;
      skippedCourses.push({
        courseId,
        courseCode: code,
        courseName: name,
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
        reason: `Exceeds the ${allowedHours}-hour credit allowance (${currentHours + creditHours} h).`,
      });
      return;
    }

    coursesToAdd.push({
      courseId,
      courseCode: code,
      courseName: name,
      creditHours,
      source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
      isMandatory: true,
    });
    inDraft.add(courseId);
    companionList.push(candidate);
    currentHours += creditHours;
  });

  // 2. Eligible courses (only if every offered mandatory course is now included, per Req 63).
  if (!missedOfferedMandatory && creditCap != null) {
    const preferredCourseIds = new Set(
      (preferences || [])
        .filter((pref) => pref.kind === 'preferred_group' && pref.course)
        .map((pref) => idOf(pref.course)),
    );

    const rankedEligible = [...eligible]
      .filter((course) => !inDraft.has(idOf(course.id ?? course._id ?? course.courseId)))
      .sort((a, b) => {
        const semDiff = (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99);
        if (semDiff !== 0) return semDiff;
        const typeDiff = (COURSE_TYPE_PRIORITY[a.courseType] ?? 9) - (COURSE_TYPE_PRIORITY[b.courseType] ?? 9);
        if (typeDiff !== 0) return typeDiff;
        const aPref = preferredCourseIds.has(idOf(a.id ?? a._id ?? a.courseId)) ? 0 : 1;
        const bPref = preferredCourseIds.has(idOf(b.id ?? b._id ?? b.courseId)) ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
        return String(a.code || '').localeCompare(String(b.code || ''));
      });

    rankedEligible.forEach((course) => {
      if (reachedMaxCourses()) return;
      const courseId = idOf(course.id ?? course._id ?? course.courseId);
      const creditHours = Number(course.creditHours || 0);
      if (currentHours + creditHours > creditCap) return;
      const companionCheck = fitsCompanionLimits(course);
      if (!companionCheck.ok) return;

      coursesToAdd.push({
        courseId,
        courseCode: course.code,
        courseName: course.name || '',
        creditHours,
        source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory: false,
      });
      inDraft.add(courseId);
      companionList.push(course);
      currentHours += creditHours;
    });
  }

  return {
    coursesToAdd,
    skippedCourses,
    projectedSelectedHours: currentHours,
  };
}

/** Human-readable description for a single ranked student preference item. */
export function describePreference(pref) {
  const day = DAY_NAMES[pref.day] || pref.day;
  if (pref.kind === 'day_off') return `Day off: ${day}`;
  if (pref.kind === 'preferred_day') return `Prefer ${day}`;
  if (pref.kind === 'avoided_day') return `Avoid ${day}`;
  if (pref.kind === 'preferred_time_range') {
    return `Prefer ${minutesToHHmm(pref.startMinute)}–${minutesToHHmm(pref.endMinute)}`;
  }
  if (pref.kind === 'avoided_time_range') {
    return `Avoid ${minutesToHHmm(pref.startMinute)}–${minutesToHHmm(pref.endMinute)}`;
  }
  if (pref.kind === 'preferred_group') {
    const code = pref.course?.code || pref.courseCode || 'Course';
    const type = COMPONENT_LABELS[pref.componentType] || pref.componentType || 'Slot';
    return `Prefer ${code} ${type} ${pref.groupNumber}`;
  }
  return 'Scheduling preference';
}

function sectionsOverlap(sectionA, sectionB) {
  const meetingsA = sectionA?.meetings || [];
  const meetingsB = sectionB?.meetings || [];
  for (let i = 0; i < meetingsA.length; i += 1) {
    for (let j = 0; j < meetingsB.length; j += 1) {
      if (meetingsOverlap(meetingsA[i], meetingsB[j])) return meetingsA[i];
    }
  }
  return null;
}

function meetingOverlapsRange(meeting, startMinute, endMinute) {
  return meeting.startMinute < endMinute && startMinute < meeting.endMinute;
}

function meetingInsideRange(meeting, startMinute, endMinute) {
  return meeting.startMinute >= startMinute && meeting.endMinute <= endMinute;
}

/**
 * Evaluates a set of placed slots against the student's ranked preferences, campus days, and
 * idle gaps between classes on the same day.
 *
 * `placedSlots`: [{ courseId, courseCode, componentType, section }]
 */
export function evaluateTimetableMetrics(placedSlots, preferences = [], targetCourseIds = null) {
  const sortedPrefs = [...(preferences || [])].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  const totalPrefs = sortedPrefs.length;
  const targetSet = targetCourseIds
    ? (targetCourseIds instanceof Set ? targetCourseIds : new Set([...targetCourseIds].map(String)))
    : new Set(placedSlots.map((slot) => idOf(slot.courseId)));

  const allMeetings = [];
  const slotByCourseComponent = new Map();
  placedSlots.forEach((slot) => {
    if (!slot?.section) return;
    slotByCourseComponent.set(`${idOf(slot.courseId)}:${slot.componentType}`, slot.section);
    (slot.section.meetings || []).forEach((meeting) => allMeetings.push(meeting));
  });

  // Campus days and idle gaps between classes.
  const meetingsByDay = new Map();
  allMeetings.forEach((meeting) => {
    if (!meetingsByDay.has(meeting.day)) meetingsByDay.set(meeting.day, []);
    meetingsByDay.get(meeting.day).push(meeting);
  });

  const activeDays = DAY_ORDER.filter((day) => meetingsByDay.has(day));
  let totalIdleMinutes = 0;
  meetingsByDay.forEach((dayMeetings) => {
    const ordered = [...dayMeetings].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
    for (let i = 1; i < ordered.length; i += 1) {
      const gap = ordered[i].startMinute - ordered[i - 1].endMinute;
      if (gap > 0) totalIdleMinutes += gap;
    }
  });

  let preferenceScore = 0;
  let maxPreferenceScore = 0;
  const satisfiedPreferences = [];
  const unsatisfiedPreferences = [];
  const notApplicablePreferences = [];

  sortedPrefs.forEach((pref, index) => {
    const rank = Number(pref.priority || index + 1);
    const weight = (totalPrefs - rank + 1) * 20;
    const entryBase = {
      id: idOf(pref._id) || `pref-${rank}`,
      kind: pref.kind,
      priority: rank,
      label: describePreference(pref),
    };

    if (pref.kind === 'preferred_group') {
      const prefCourseId = idOf(pref.course);
      if (!targetSet.has(prefCourseId)) {
        notApplicablePreferences.push({ ...entryBase, status: 'not_applicable' });
        return;
      }
      maxPreferenceScore += weight;
      const assigned = slotByCourseComponent.get(`${prefCourseId}:${pref.componentType}`);
      const matched = Boolean(assigned && Number(assigned.groupNumber) === Number(pref.groupNumber));
      if (matched) {
        preferenceScore += weight;
        satisfiedPreferences.push({ ...entryBase, status: 'satisfied' });
      } else {
        unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      }
      return;
    }

    maxPreferenceScore += weight;
    if (!allMeetings.length) {
      unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      return;
    }

    if (pref.kind === 'day_off' || pref.kind === 'avoided_day') {
      const hits = allMeetings.filter((m) => m.day === pref.day).length;
      if (hits === 0) {
        preferenceScore += weight;
        satisfiedPreferences.push({ ...entryBase, status: 'satisfied' });
      } else {
        // Partial affinity: fewer meetings on an avoided day still scores better than many.
        const ratio = (allMeetings.length - hits) / allMeetings.length;
        preferenceScore += Math.round(weight * ratio * 0.5);
        unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      }
      return;
    }

    if (pref.kind === 'preferred_day') {
      const hits = allMeetings.filter((m) => m.day === pref.day).length;
      if (hits > 0) {
        const ratio = hits / allMeetings.length;
        preferenceScore += Math.round(weight * (0.7 + 0.3 * ratio));
        satisfiedPreferences.push({ ...entryBase, status: 'satisfied' });
      } else {
        unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      }
      return;
    }

    if (pref.kind === 'preferred_time_range') {
      const inside = allMeetings.filter((m) => meetingInsideRange(m, pref.startMinute, pref.endMinute)).length;
      if (inside === allMeetings.length) {
        preferenceScore += weight;
        satisfiedPreferences.push({ ...entryBase, status: 'satisfied' });
      } else {
        preferenceScore += Math.round(weight * (inside / allMeetings.length) * 0.65);
        unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      }
      return;
    }

    if (pref.kind === 'avoided_time_range') {
      const overlaps = allMeetings.filter((m) => meetingOverlapsRange(m, pref.startMinute, pref.endMinute)).length;
      if (overlaps === 0) {
        preferenceScore += weight;
        satisfiedPreferences.push({ ...entryBase, status: 'satisfied' });
      } else {
        const cleanRatio = (allMeetings.length - overlaps) / allMeetings.length;
        preferenceScore += Math.round(weight * cleanRatio * 0.6);
        unsatisfiedPreferences.push({ ...entryBase, status: 'unsatisfied' });
      }
    }
  });

  return {
    preferenceScore,
    maxPreferenceScore,
    satisfiedCount: satisfiedPreferences.length,
    applicablePreferenceCount: satisfiedPreferences.length + unsatisfiedPreferences.length,
    satisfiedPreferences,
    unsatisfiedPreferences,
    notApplicablePreferences,
    campusDays: activeDays.length,
    activeDays,
    totalIdleMinutes,
  };
}

/** Local heuristic score for ordering one variable's candidate sections before backtracking. */
function localSectionPreferenceScore(courseId, componentType, section, preferences, heldSet) {
  const meetings = section.meetings || [];
  const totalPrefs = preferences.length;
  let score = 0;

  preferences.forEach((pref, index) => {
    const rank = Number(pref.priority || index + 1);
    const weight = (totalPrefs - rank + 1) * 20;
    if (pref.kind === 'preferred_group') {
      if (idOf(pref.course) === courseId && pref.componentType === componentType
        && Number(section.groupNumber) === Number(pref.groupNumber)) {
        score += weight * 2;
      }
      return;
    }
    if (!meetings.length) return;
    if (pref.kind === 'day_off') {
      if (meetings.some((m) => m.day === pref.day)) score -= weight * 1.5;
      else score += weight * 0.25;
    } else if (pref.kind === 'avoided_day') {
      if (meetings.some((m) => m.day === pref.day)) score -= weight;
      else score += weight * 0.2;
    } else if (pref.kind === 'preferred_day') {
      const hits = meetings.filter((m) => m.day === pref.day).length;
      if (hits > 0) score += (weight * hits) / meetings.length;
    } else if (pref.kind === 'preferred_time_range') {
      const inside = meetings.filter((m) => meetingInsideRange(m, pref.startMinute, pref.endMinute)).length;
      score += (weight * inside) / meetings.length;
    } else if (pref.kind === 'avoided_time_range') {
      const hits = meetings.filter((m) => meetingOverlapsRange(m, pref.startMinute, pref.endMinute)).length;
      if (hits > 0) score -= (weight * hits) / meetings.length;
      else score += weight * 0.2;
    }
  });

  // Minor deterministic tie-breakers: preserve already-held slot slightly, then more remaining seats.
  if (heldSet.has(idOf(section))) score += 1;
  score += Math.min(effectiveRemainingSeats(section, heldSet), 50) * 0.01;
  return score;
}

function sectionSignatureKey(placementMap) {
  return [...placementMap.entries()]
    .filter(([, section]) => Boolean(section))
    .map(([varKey, section]) => `${varKey}=${idOf(section)}`)
    .sort()
    .join('|');
}

function meetingTimeSignature(placementMap) {
  const parts = [];
  placementMap.forEach((section) => {
    if (!section) return;
    (section.meetings || []).forEach((m) => {
      parts.push(`${m.day}:${m.startMinute}-${m.endMinute}`);
    });
  });
  return parts.sort().join('|');
}

function compareEvaluatedCandidates(a, b) {
  if (b.assignedCount !== a.assignedCount) return b.assignedCount - a.assignedCount;
  if (b.mandatoryAssignedCount !== a.mandatoryAssignedCount) return b.mandatoryAssignedCount - a.mandatoryAssignedCount;
  if (b.metrics.preferenceScore !== a.metrics.preferenceScore) return b.metrics.preferenceScore - a.metrics.preferenceScore;
  if (b.metrics.satisfiedCount !== a.metrics.satisfiedCount) return b.metrics.satisfiedCount - a.metrics.satisfiedCount;
  if (a.metrics.campusDays !== b.metrics.campusDays) return a.metrics.campusDays - b.metrics.campusDays;
  if (a.metrics.totalIdleMinutes !== b.metrics.totalIdleMinutes) return a.metrics.totalIdleMinutes - b.metrics.totalIdleMinutes;
  return a.sectionKey.localeCompare(b.sectionKey);
}

/**
 * Picks up to `maxAlternatives` top-ranked solutions while preferring genuinely distinct
 * weekly time shapes over duplicate-time section variants.
 */
function pickDiverseTop(candidates, maxAlternatives) {
  if (!candidates.length) return [];
  const sorted = [...candidates].sort(compareEvaluatedCandidates);
  const chosen = [];
  const usedSectionKeys = new Set();
  const usedTimeKeys = new Set();

  // Pass 1: distinct weekly meeting-time signatures.
  for (let i = 0; i < sorted.length && chosen.length < maxAlternatives; i += 1) {
    const candidate = sorted[i];
    if (usedSectionKeys.has(candidate.sectionKey) || usedTimeKeys.has(candidate.timeKey)) continue;
    chosen.push(candidate);
    usedSectionKeys.add(candidate.sectionKey);
    usedTimeKeys.add(candidate.timeKey);
  }

  // Pass 2: if fewer than maxAlternatives have distinct time shapes, fill with distinct section combinations.
  for (let i = 0; i < sorted.length && chosen.length < maxAlternatives; i += 1) {
    const candidate = sorted[i];
    if (usedSectionKeys.has(candidate.sectionKey)) continue;
    chosen.push(candidate);
    usedSectionKeys.add(candidate.sectionKey);
  }

  return chosen;
}

/**
 * Bounded deterministic CSP solver that proposes up to `maxAlternatives` (default 3)
 * conflict-free, capacity-safe timetables for an advising student's courses.
 * Falls back to best-effort partial fill with clear diagnostics when no complete solution exists.
 */
export function solveTimetableAlternatives({
  courses = [],
  sectionsByOffering = new Map(),
  preferences = [],
  lockedSlots = [],
  heldSectionIds = [],
  maxAlternatives = 3,
  limits = DEFAULT_SOLVER_LIMITS,
}) {
  const effectiveLimits = { ...DEFAULT_SOLVER_LIMITS, ...limits };
  const heldSet = heldSectionIds instanceof Set
    ? heldSectionIds
    : new Set((heldSectionIds || []).map(String));
  const sectionsMap = sectionsByOffering instanceof Map
    ? sectionsByOffering
    : new Map(Object.entries(sectionsByOffering || {}));
  const sortedPrefs = [...(preferences || [])].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  const targetCourseIds = new Set(courses.map((c) => idOf(c.courseId ?? c._id ?? c.id)));
  const maxAlts = Math.max(1, Math.min(Number(maxAlternatives) || 3, 5));

  const lockByKey = new Map();
  (lockedSlots || []).forEach((lock) => {
    const key = `${idOf(lock.courseId)}:${lock.type}`;
    lockByKey.set(key, idOf(lock.sectionId));
  });

  const diagnostics = [];
  const variables = [];

  courses.forEach((course) => {
    const courseId = idOf(course.courseId ?? course._id ?? course.id);
    const offeringId = idOf(course.offeringId ?? course.offering);
    const offeringSections = sectionsMap.get(offeringId) || [];

    COMPONENTS.forEach((componentType) => {
      if (requiredMeetingCount(course, componentType) <= 0) return;
      const key = `${courseId}:${componentType}`;
      const ofType = offeringSections.filter((s) => s.type === componentType);
      const lockedSectionId = lockByKey.get(key) || null;
      variables.push({
        key,
        itemId: course.itemId ? idOf(course.itemId) : null,
        courseId,
        courseCode: course.courseCode || course.code,
        courseName: course.courseName || course.name || '',
        creditHours: Number(course.creditHours || 0),
        source: course.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory: Boolean(course.isMandatory),
        componentType,
        lockedSectionId,
        allSections: ofType,
        domain: [],
        blockedReason: null,
        blockedDetail: null,
      });
    });
  });

  const requiredCount = variables.length;

  // Validate locked slots first and ensure locked slots do not clash with one another.
  const lockedPlaced = [];
  let lockedFatalError = false;
  variables.forEach((variable) => {
    if (!variable.lockedSectionId) return;
    const section = variable.allSections.find((s) => idOf(s) === variable.lockedSectionId);
    if (!section) {
      lockedFatalError = true;
      diagnostics.push({
        code: 'locked_slot_invalid',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        sectionId: variable.lockedSectionId,
        message: `Locked ${variable.courseCode} ${variable.componentType} slot is no longer part of this term's published offering.`,
      });
      return;
    }
    if (effectiveRemainingSeats(section, heldSet) <= 0) {
      lockedFatalError = true;
      diagnostics.push({
        code: 'locked_slot_full',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        sectionId: idOf(section),
        message: `Locked ${sectionLabel(section, variable.courseCode)} has no available seats remaining.`,
      });
      return;
    }
    const existingClash = lockedPlaced.find((entry) => sectionsOverlap(entry.section, section));
    if (existingClash) {
      const hit = sectionsOverlap(existingClash.section, section);
      lockedFatalError = true;
      diagnostics.push({
        code: 'locked_slot_clash',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        sectionId: idOf(section),
        message: `Locked ${sectionLabel(section, variable.courseCode)} clashes with locked ${sectionLabel(existingClash.section, existingClash.variable.courseCode)} on ${describeMeeting(hit)}. Unlock one of them to continue.`,
      });
      return;
    }
    variable.domain = [section];
    lockedPlaced.push({ variable, section });
  });

  if (lockedFatalError) {
    return {
      completeFound: false,
      searchIncomplete: false,
      diagnostics,
      alternatives: [],
    };
  }

  // Build candidate domains for unlocked variables, recording exact root causes when empty.
  const blockedVariables = [];
  variables.forEach((variable) => {
    if (variable.lockedSectionId) return;

    if (!variable.allSections.length) {
      variable.blockedReason = 'no_sections_offered';
      variable.blockedDetail = `${variable.courseCode} has no ${variable.componentType} sections offered this term.`;
      diagnostics.push({
        code: 'no_sections_offered',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        message: variable.blockedDetail,
      });
      blockedVariables.push(variable);
      return;
    }

    const withSeats = variable.allSections.filter((s) => effectiveRemainingSeats(s, heldSet) > 0);
    if (!withSeats.length) {
      variable.blockedReason = 'capacity_full';
      variable.blockedDetail = `All ${variable.courseCode} ${variable.componentType} sections are currently full.`;
      diagnostics.push({
        code: 'capacity_full',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        message: variable.blockedDetail,
      });
      blockedVariables.push(variable);
      return;
    }

    let firstLockClash = null;
    const compatible = withSeats.filter((section) => {
      const clashEntry = lockedPlaced.find((entry) => sectionsOverlap(entry.section, section));
      if (clashEntry && !firstLockClash) {
        firstLockClash = {
          section,
          lockedLabel: sectionLabel(clashEntry.section, clashEntry.variable.courseCode),
          hit: sectionsOverlap(clashEntry.section, section),
        };
      }
      return !clashEntry;
    });

    if (!compatible.length) {
      variable.blockedReason = 'locked_slot_clash';
      variable.blockedDetail = firstLockClash
        ? `Every available ${variable.courseCode} ${variable.componentType} slot clashes with locked ${firstLockClash.lockedLabel} (${describeMeeting(firstLockClash.hit)}).`
        : `Every available ${variable.courseCode} ${variable.componentType} slot clashes with a locked slot.`;
      diagnostics.push({
        code: 'locked_slot_clash',
        courseId: variable.courseId,
        courseCode: variable.courseCode,
        componentType: variable.componentType,
        message: variable.blockedDetail,
      });
      blockedVariables.push(variable);
      return;
    }

    variable.domain = compatible
      .map((section) => ({
        section,
        localScore: localSectionPreferenceScore(variable.courseId, variable.componentType, section, sortedPrefs, heldSet),
      }))
      .sort((a, b) => (
        (b.localScore - a.localScore)
        || (Number(a.section.groupNumber || 0) - Number(b.section.groupNumber || 0))
        || idOf(a.section).localeCompare(idOf(b.section))
      ))
      .map((entry) => entry.section);
  });

  // Helper to materialize a placement map into a ranked alternative payload.
  const materializeAlternative = (placementMap, rank) => {
    const placedSlots = [];
    const unassignedComponents = [];

    variables.forEach((variable) => {
      const section = placementMap.get(variable.key) || null;
      if (section) {
        placedSlots.push({
          courseId: variable.courseId,
          courseCode: variable.courseCode,
          componentType: variable.componentType,
          section,
          isMandatory: variable.isMandatory,
        });
      } else {
        let reason = variable.blockedReason || 'timetable_clash';
        let detail = variable.blockedDetail;
        if (!detail) {
          // Identify which placed slot blocks this variable's available sections.
          const sampleSection = variable.domain[0];
          const blocking = sampleSection
            ? placedSlots.find((placed) => sectionsOverlap(placed.section, sampleSection))
            : null;
          detail = blocking
            ? `Every available ${variable.courseCode} ${variable.componentType} clashes with assigned slots (e.g. ${sectionLabel(blocking.section, blocking.courseCode)}).`
            : `No conflict-free ${variable.courseCode} ${variable.componentType} slot could be placed with the remaining courses.`;
        }
        unassignedComponents.push({
          courseId: variable.courseId,
          courseCode: variable.courseCode,
          componentType: variable.componentType,
          reason,
          detail,
        });
      }
    });

    const metrics = evaluateTimetableMetrics(placedSlots, sortedPrefs, targetCourseIds);
    const assignments = courses.map((course) => {
      const courseId = idOf(course.courseId ?? course._id ?? course.id);
      const secObj = {
        lecture: placementMap.get(`${courseId}:lecture`) || null,
        tutorial: placementMap.get(`${courseId}:tutorial`) || null,
        lab: placementMap.get(`${courseId}:lab`) || null,
      };
      return {
        itemId: course.itemId ? idOf(course.itemId) : null,
        courseId,
        courseCode: course.courseCode || course.code,
        courseName: course.courseName || course.name || '',
        creditHours: Number(course.creditHours || 0),
        source: course.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory: Boolean(course.isMandatory),
        sections: {
          lecture: secObj.lecture ? idOf(secObj.lecture) : null,
          tutorial: secObj.tutorial ? idOf(secObj.tutorial) : null,
          lab: secObj.lab ? idOf(secObj.lab) : null,
        },
        sectionObjects: secObj,
      };
    });

    return {
      rank,
      isPartial: unassignedComponents.length > 0,
      assignedCount: placedSlots.length,
      requiredCount,
      metrics,
      assignments,
      unassignedComponents,
    };
  };

  // Trivial case: courses have no required meetings (e.g. bachelor project only).
  if (requiredCount === 0) {
    return {
      completeFound: true,
      searchIncomplete: false,
      diagnostics: [],
      alternatives: [materializeAlternative(new Map(), 1)],
    };
  }

  const initialPlacement = new Map();
  lockedPlaced.forEach(({ variable, section }) => {
    initialPlacement.set(variable.key, section);
  });

  const unlockedVariables = variables.filter((v) => !v.lockedSectionId && v.domain.length > 0);
  const variableTieOrder = (a, b) => (
    (Number(b.isMandatory) - Number(a.isMandatory))
    || (COMPONENTS.indexOf(a.componentType) - COMPONENTS.indexOf(b.componentType))
    || a.courseCode.localeCompare(b.courseCode)
  );

  const evaluateCandidateMap = (placementMap) => {
    const placedSlots = [];
    let mandatoryAssignedCount = 0;
    variables.forEach((v) => {
      const sec = placementMap.get(v.key);
      if (!sec) return;
      if (v.isMandatory) mandatoryAssignedCount += 1;
      placedSlots.push({
        courseId: v.courseId,
        courseCode: v.courseCode,
        componentType: v.componentType,
        section: sec,
      });
    });
    return {
      placement: new Map(placementMap),
      assignedCount: placedSlots.length,
      mandatoryAssignedCount,
      metrics: evaluateTimetableMetrics(placedSlots, sortedPrefs, targetCourseIds),
      sectionKey: sectionSignatureKey(placementMap),
      timeKey: meetingTimeSignature(placementMap),
    };
  };

  // ------------------------------------------------------------------
  // Phase 1: Complete-schedule bounded MRV backtracking
  // ------------------------------------------------------------------
  const completeCandidates = [];
  const seenCompleteKeys = new Set();
  let nodesVisited = 0;
  let searchIncomplete = false;
  let deepestConflictVar = null;
  let deepestDepth = -1;

  if (blockedVariables.length === 0) {
    const placedSections = lockedPlaced.map((e) => e.section);
    const assignedFlags = new Array(unlockedVariables.length).fill(false);

    const searchComplete = (depth) => {
      if (completeCandidates.length >= effectiveLimits.maxCandidates) return;
      if (nodesVisited >= effectiveLimits.maxNodes) {
        searchIncomplete = true;
        return;
      }
      nodesVisited += 1;

      if (depth === unlockedVariables.length) {
        const key = sectionSignatureKey(initialPlacement);
        if (!seenCompleteKeys.has(key)) {
          seenCompleteKeys.add(key);
          completeCandidates.push(evaluateCandidateMap(initialPlacement));
        }
        return;
      }

      // MRV selection with forward checking across all unassigned variables.
      let chosenIndex = -1;
      let chosenFeasible = null;

      for (let i = 0; i < unlockedVariables.length; i += 1) {
        if (assignedFlags[i]) continue;
        const variable = unlockedVariables[i];
        const feasible = [];
        for (let j = 0; j < variable.domain.length; j += 1) {
          const sec = variable.domain[j];
          let clashes = false;
          for (let k = 0; k < placedSections.length; k += 1) {
            if (sectionsOverlap(placedSections[k], sec)) {
              clashes = true;
              break;
            }
          }
          if (!clashes) feasible.push(sec);
        }

        if (feasible.length === 0) {
          if (depth > deepestDepth) {
            deepestDepth = depth;
            deepestConflictVar = variable;
          }
          return; // dead end — prune immediately
        }

        if (
          chosenIndex === -1
          || feasible.length < chosenFeasible.length
          || (feasible.length === chosenFeasible.length
            && variableTieOrder(variable, unlockedVariables[chosenIndex]) < 0)
        ) {
          chosenIndex = i;
          chosenFeasible = feasible;
        }
      }

      if (chosenIndex === -1) return;
      const variable = unlockedVariables[chosenIndex];
      assignedFlags[chosenIndex] = true;

      for (let i = 0; i < chosenFeasible.length; i += 1) {
        if (completeCandidates.length >= effectiveLimits.maxCandidates || searchIncomplete) break;
        const section = chosenFeasible[i];
        initialPlacement.set(variable.key, section);
        placedSections.push(section);
        searchComplete(depth + 1);
        placedSections.pop();
        initialPlacement.delete(variable.key);
      }

      assignedFlags[chosenIndex] = false;
    };

    searchComplete(0);
  }

  if (completeCandidates.length > 0) {
    const selected = pickDiverseTop(completeCandidates, maxAlts);
    return {
      completeFound: true,
      searchIncomplete,
      diagnostics: searchIncomplete
        ? [{
          code: 'search_limit_reached',
          message: 'The search reached its exploration limit; showing the best valid timetables found so far. Lock preferred slots to narrow the search.',
        }]
        : [],
      alternatives: selected.map((candidate, index) => materializeAlternative(candidate.placement, index + 1)),
    };
  }

  // ------------------------------------------------------------------
  // Phase 2: Best-effort partial fill fallback (maximize placed slots)
  // ------------------------------------------------------------------
  if (blockedVariables.length === 0) {
    if (searchIncomplete) {
      diagnostics.push({
        code: 'search_limit_reached',
        message: 'No complete timetable was found before the search limit was reached. Showing best-effort partial timetables; lock a few slots or adjust courses to narrow the search.',
      });
    } else if (deepestConflictVar) {
      diagnostics.push({
        code: 'timetable_clash',
        courseId: deepestConflictVar.courseId,
        courseCode: deepestConflictVar.courseCode,
        componentType: deepestConflictVar.componentType,
        message: `No complete conflict-free combination exists across all selected courses (${deepestConflictVar.courseCode} ${deepestConflictVar.componentType} could not fit without clashing). Showing best-effort partial options.`,
      });
    } else {
      diagnostics.push({
        code: 'timetable_clash',
        message: 'No complete conflict-free combination exists for the selected courses. Showing best-effort partial options.',
      });
    }
  }

  // Order unlocked variables for partial placement: mandatory first, smallest domain first, lectures before tutorials/labs.
  const partialVars = [...unlockedVariables].sort((a, b) => (
    (Number(b.isMandatory) - Number(a.isMandatory))
    || (a.domain.length - b.domain.length)
    || variableTieOrder(a, b)
  ));

  const remainingMandatorySuffix = new Array(partialVars.length + 1).fill(0);
  for (let i = partialVars.length - 1; i >= 0; i -= 1) {
    remainingMandatorySuffix[i] = remainingMandatorySuffix[i + 1] + (partialVars[i].isMandatory ? 1 : 0);
  }

  const partialPlacement = new Map(initialPlacement);
  const placedSections = lockedPlaced.map((e) => e.section);
  let partialNodes = 0;
  let partialIncomplete = false;
  let bestAssigned = lockedPlaced.length;
  let bestMandatory = lockedPlaced.filter((e) => e.variable.isMandatory).length;
  let partialCandidates = [];
  const seenPartialKeys = new Set();

  const recordPartial = () => {
    const candidate = evaluateCandidateMap(partialPlacement);
    if (
      candidate.assignedCount < bestAssigned
      || (candidate.assignedCount === bestAssigned && candidate.mandatoryAssignedCount < bestMandatory)
    ) {
      return;
    }
    if (
      candidate.assignedCount > bestAssigned
      || (candidate.assignedCount === bestAssigned && candidate.mandatoryAssignedCount > bestMandatory)
    ) {
      bestAssigned = candidate.assignedCount;
      bestMandatory = candidate.mandatoryAssignedCount;
      partialCandidates = [candidate];
      seenPartialKeys.clear();
      seenPartialKeys.add(candidate.sectionKey);
      return;
    }
    if (!seenPartialKeys.has(candidate.sectionKey) && partialCandidates.length < effectiveLimits.maxCandidates) {
      seenPartialKeys.add(candidate.sectionKey);
      partialCandidates.push(candidate);
    }
  };

  const searchPartial = (index, placedCount, mandatoryCount) => {
    if (partialNodes >= effectiveLimits.maxPartialNodes) {
      partialIncomplete = true;
      return;
    }
    partialNodes += 1;

    const remainingTotal = partialVars.length - index;
    // Upper-bound pruning: cannot beat or tie the best placement count.
    if (placedCount + remainingTotal < bestAssigned) return;
    if (
      placedCount + remainingTotal === bestAssigned
      && mandatoryCount + remainingMandatorySuffix[index] < bestMandatory
    ) {
      return;
    }

    if (index === partialVars.length) {
      recordPartial();
      return;
    }

    const variable = partialVars[index];
    let triedAny = false;

    for (let i = 0; i < variable.domain.length; i += 1) {
      if (partialIncomplete) break;
      const section = variable.domain[i];
      let clashes = false;
      for (let k = 0; k < placedSections.length; k += 1) {
        if (sectionsOverlap(placedSections[k], section)) {
          clashes = true;
          break;
        }
      }
      if (clashes) continue;

      triedAny = true;
      partialPlacement.set(variable.key, section);
      placedSections.push(section);
      searchPartial(
        index + 1,
        placedCount + 1,
        mandatoryCount + (variable.isMandatory ? 1 : 0),
      );
      placedSections.pop();
      partialPlacement.delete(variable.key);
    }

    // Branch leaving this variable unassigned (only if leaving it out can still tie or beat bestAssigned).
    if (!partialIncomplete && (!triedAny || (placedCount + (remainingTotal - 1) >= bestAssigned))) {
      searchPartial(index + 1, placedCount, mandatoryCount);
    }
  };

  searchPartial(0, lockedPlaced.length, bestMandatory);

  // Guarantee at least the locked-only placement if nothing else could be placed.
  if (!partialCandidates.length) {
    partialCandidates.push(evaluateCandidateMap(partialPlacement));
  }

  if (partialIncomplete && !diagnostics.some((d) => d.code === 'search_limit_reached')) {
    diagnostics.push({
      code: 'search_limit_reached',
      message: 'The partial-schedule search reached its exploration limit; showing the best partial options found so far.',
    });
  }

  const selectedPartial = pickDiverseTop(partialCandidates, maxAlts);
  return {
    completeFound: false,
    searchIncomplete: searchIncomplete || partialIncomplete,
    diagnostics,
    alternatives: selectedPartial.map((candidate, index) => materializeAlternative(candidate.placement, index + 1)),
  };
}
