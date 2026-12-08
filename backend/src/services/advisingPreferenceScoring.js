/**
 * Pure student preference scoring, seat-hold math, and draft fingerprinting for advising auto-scheduling.
 */
import * as E from '../constants/index.js';
import { minutesToHHmm } from '../models/_shared.js';
import { liveItems } from './advisingRules.js';
import { computeGapStats } from './timetableSearch.js';

const DAY_NAMES = Object.freeze({
  SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday',
});
const COMPONENT_LABELS = Object.freeze({ lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' });
const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

/** Deterministic draft fingerprint used to detect concurrent edits between preview and apply. */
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

/** Remaining seats for this student, crediting +1 when the draft already holds a seat in `section`. */
export function effectiveRemainingSeats(section, heldSectionIds = new Set()) {
  const held = heldSectionIds instanceof Set ? heldSectionIds : new Set([...heldSectionIds].map(String));
  const base = Math.max(0, Number(section?.capacity || 0) - Number(section?.assignedCount || 0));
  return base + (held.has(idOf(section)) ? 1 : 0);
}

/** Human-readable label for a SchedulingPreference item. */
export function describePreference(pref) {
  const day = DAY_NAMES[pref.day] || pref.day;
  if (pref.kind === 'day_off') return `Day off: ${day}`;
  if (pref.kind === 'preferred_day') return `Prefer ${day}`;
  if (pref.kind === 'avoided_day') return `Avoid ${day}`;
  if (pref.kind === 'preferred_time_range') return `Prefer ${minutesToHHmm(pref.startMinute)}–${minutesToHHmm(pref.endMinute)}`;
  if (pref.kind === 'avoided_time_range') return `Avoid ${minutesToHHmm(pref.startMinute)}–${minutesToHHmm(pref.endMinute)}`;
  if (pref.kind === 'preferred_group') {
    const code = pref.course?.code || pref.courseCode || 'Course';
    return `Prefer ${code} ${COMPONENT_LABELS[pref.componentType] || pref.componentType || 'Slot'} ${pref.groupNumber}`;
  }
  return 'Scheduling preference';
}

const overlapsRange = (m, start, end) => m.startMinute < end && start < m.endMinute;
const insideRange = (m, start, end) => m.startMinute >= start && m.endMinute <= end;

/** Scores a timetable against ranked student preferences, campus days, and idle gaps. */
export function evaluateTimetableMetrics(placedSlots, preferences = [], targetCourseIds = null) {
  const sorted = [...(preferences || [])].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  const targetSet = targetCourseIds
    ? (targetCourseIds instanceof Set ? targetCourseIds : new Set([...targetCourseIds].map(String)))
    : new Set(placedSlots.map((slot) => idOf(slot.courseId)));

  const allMeetings = [];
  const byCourseComp = new Map();
  placedSlots.forEach((slot) => {
    if (!slot?.section) return;
    byCourseComp.set(`${idOf(slot.courseId)}:${slot.componentType}`, slot.section);
    (slot.section.meetings || []).forEach((m) => allMeetings.push(m));
  });

  const { activeDays, campusDays, totalIdleMinutes } = computeGapStats(allMeetings);
  let preferenceScore = 0;
  let maxPreferenceScore = 0;
  const satisfiedPreferences = [];
  const unsatisfiedPreferences = [];
  const notApplicablePreferences = [];

  sorted.forEach((pref, index) => {
    const rank = Number(pref.priority || index + 1);
    const weight = (sorted.length - rank + 1) * 20;
    const base = { id: idOf(pref._id) || `pref-${rank}`, kind: pref.kind, priority: rank, label: describePreference(pref) };

    if (pref.kind === 'preferred_group') {
      const cid = idOf(pref.course);
      if (!targetSet.has(cid)) { notApplicablePreferences.push({ ...base, status: 'not_applicable' }); return; }
      maxPreferenceScore += weight;
      const assigned = byCourseComp.get(`${cid}:${pref.componentType}`);
      if (assigned && Number(assigned.groupNumber) === Number(pref.groupNumber)) {
        preferenceScore += weight;
        satisfiedPreferences.push({ ...base, status: 'satisfied' });
      } else {
        unsatisfiedPreferences.push({ ...base, status: 'unsatisfied' });
      }
      return;
    }

    maxPreferenceScore += weight;
    if (!allMeetings.length) { unsatisfiedPreferences.push({ ...base, status: 'unsatisfied' }); return; }

    let matched = false;
    let earned = 0;
    if (pref.kind === 'day_off' || pref.kind === 'avoided_day') {
      const hits = allMeetings.filter((m) => m.day === pref.day).length;
      matched = hits === 0;
      earned = matched ? weight : Math.round(weight * ((allMeetings.length - hits) / allMeetings.length) * 0.5);
    } else if (pref.kind === 'preferred_day') {
      const hits = allMeetings.filter((m) => m.day === pref.day).length;
      matched = hits > 0;
      earned = matched ? Math.round(weight * (0.7 + 0.3 * (hits / allMeetings.length))) : 0;
    } else if (pref.kind === 'preferred_time_range') {
      const inside = allMeetings.filter((m) => insideRange(m, pref.startMinute, pref.endMinute)).length;
      matched = inside === allMeetings.length;
      earned = matched ? weight : Math.round(weight * (inside / allMeetings.length) * 0.65);
    } else if (pref.kind === 'avoided_time_range') {
      const hits = allMeetings.filter((m) => overlapsRange(m, pref.startMinute, pref.endMinute)).length;
      matched = hits === 0;
      earned = matched ? weight : Math.round(weight * ((allMeetings.length - hits) / allMeetings.length) * 0.6);
    }

    preferenceScore += earned;
    (matched ? satisfiedPreferences : unsatisfiedPreferences).push({ ...base, status: matched ? 'satisfied' : 'unsatisfied' });
  });

  return {
    preferenceScore,
    maxPreferenceScore,
    satisfiedCount: satisfiedPreferences.length,
    applicablePreferenceCount: satisfiedPreferences.length + unsatisfiedPreferences.length,
    satisfiedPreferences,
    unsatisfiedPreferences,
    notApplicablePreferences,
    campusDays,
    activeDays,
    totalIdleMinutes,
  };
}

/** Local heuristic used to order candidate sections for a single variable before search. */
export function localSectionPreferenceScore(courseId, componentType, section, preferences, heldSet) {
  const meetings = section.meetings || [];
  let score = (heldSet.has(idOf(section)) ? 1 : 0) + Math.min(effectiveRemainingSeats(section, heldSet), 50) * 0.01;
  preferences.forEach((pref, index) => {
    const w = (preferences.length - Number(pref.priority || index + 1) + 1) * 20;
    if (pref.kind === 'preferred_group') {
      if (idOf(pref.course) === courseId && pref.componentType === componentType && Number(section.groupNumber) === Number(pref.groupNumber)) {
        score += w * 2;
      }
      return;
    }
    if (!meetings.length) return;
    if (pref.kind === 'day_off') score += meetings.some((m) => m.day === pref.day) ? -w * 1.5 : w * 0.25;
    else if (pref.kind === 'avoided_day') score += meetings.some((m) => m.day === pref.day) ? -w : w * 0.2;
    else if (pref.kind === 'preferred_day') score += (w * meetings.filter((m) => m.day === pref.day).length) / meetings.length;
    else if (pref.kind === 'preferred_time_range') score += (w * meetings.filter((m) => insideRange(m, pref.startMinute, pref.endMinute)).length) / meetings.length;
    else if (pref.kind === 'avoided_time_range') {
      const hits = meetings.filter((m) => overlapsRange(m, pref.startMinute, pref.endMinute)).length;
      score += hits ? -(w * hits) / meetings.length : w * 0.2;
    }
  });
  return score;
}
