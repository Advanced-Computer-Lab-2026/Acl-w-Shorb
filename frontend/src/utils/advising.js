// Pure helpers for the advising pages (Req 59, 60, 63-69). No React, so they run under `node --test`.
import { ATTEMPT_RESULT_LABELS, ATTEMPT_TYPE_LABELS } from '../constants/mandatoryRemovals.js';
import { ROLES } from '../constants/roles.js';

const CAIRO = 'Africa/Cairo';

/**
 * Coordinators, and Advisors still in the advising system, can change advising work (drafts, slots,
 * slot-change decisions, extra-hours requests). The server refuses everyone else, so their buttons are hidden.
 */
export const canWorkInAdvising = (user) => user?.role === ROLES.COORDINATOR
  || (user?.role === ROLES.ADVISOR && Boolean(user.advising?.isMember));

const validDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
};

/** "14 Nov 2026, 10:05" in Cairo time (the Req 67 date filter also uses Cairo days). */
export function formatCairoDateTime(value) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: CAIRO }).format(date) : 'Not recorded';
}

/** "14 Oct 2026" in Cairo time. */
export function formatCairoDate(value) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: CAIRO }).format(date) : 'Not recorded';
}

const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** "first makeup, Spring 2025/2026": the latest attempt behind a mandatory course ('' when not recorded). */
export function mandatoryAttemptDetail(source) {
  const attempt = source?.latestAttempt || source || {};
  const type = ATTEMPT_TYPE_LABELS[attempt.attemptType];
  const when = [capitalize(attempt.season), attempt.academicYear].filter(Boolean).join(' ');
  return [type, when].filter(Boolean).join(', ');
}

/** "Failed" / "Unattended": why a course is mandatory (Req 61). Both are handled the same way. */
export function mandatoryKindLabel(source) {
  const kind = source?.kind || source?.result;
  return ATTEMPT_RESULT_LABELS[kind] || (kind ? capitalize(String(kind).replace(/_/g, ' ')) : 'Not recorded');
}

/**
 * Why a course is mandatory, from its latest attempt: "Failed · first makeup, Spring 2025/2026".
 * Accepts the mandatory-list shape ({ result, latestAttempt }) and the request snapshot ({ result, attemptType, ... }).
 */
export function mandatoryReason(source) {
  if (!source?.result) return 'Not recorded';
  const result = ATTEMPT_RESULT_LABELS[source.result] || capitalize(String(source.result).replace(/_/g, ' '));
  const detail = mandatoryAttemptDetail(source);
  return detail ? `${result} · ${detail}` : result;
}

/** "Semester 4 · regular exam, Spring 2025/2026": where a mandatory course sits in the priority order (Req 61, 63). */
export function mandatoryPriorityDetail(course) {
  return [course?.semester != null ? `Semester ${course.semester}` : null, mandatoryAttemptDetail(course)]
    .filter(Boolean).join(' · ');
}

/**
 * Req 59: the allowance shown as its working-out, e.g. standard 28 h -> probation -25% -> 21 h.
 * Returns [] when no allowance is defined for the semester (the caller shows the server's message).
 */
export function allowanceSteps(creditAllowance) {
  if (!creditAllowance?.defined || creditAllowance.allowance == null) return [];
  const steps = [{ label: `Semester ${creditAllowance.semester ?? '?'} standard`, hours: creditAllowance.standardHours }];
  if (creditAllowance.isProbation) {
    steps.push({ label: `Probation, ${creditAllowance.probationReductionPercent}% fewer (rounded up)`, hours: creditAllowance.allowance });
  }
  if (creditAllowance.approvedExtraHours > 0) {
    steps.push({ label: 'Approved extra hours', hours: creditAllowance.allowance + creditAllowance.approvedExtraHours, delta: creditAllowance.approvedExtraHours });
  }
  return steps;
}

const nonNegative = (value) => Math.max(0, Number(value) || 0);

/**
 * Req 63: how the allowed hours are used. `previewHours` are the mandatory courses ticked but not yet added.
 * Widths are percentages of max(allowed, used) so an over-allowance draft still fits the strip.
 */
export function creditBudget(credit, previewHours = 0) {
  if (!credit || credit.allowedHours == null) return null;
  const allowed = nonNegative(credit.allowedHours);
  const approvedExtra = nonNegative(credit.approvedExtraHours);
  const baseAllowance = credit.standardAllowance == null
    ? Math.max(0, allowed - approvedExtra)
    : nonNegative(credit.standardAllowance);
  const mandatory = nonNegative(credit.mandatoryHours);
  const other = nonNegative(credit.selectedHours - credit.mandatoryHours);
  const preview = nonNegative(previewHours);
  const used = mandatory + other + preview;
  const extraNeeded = Math.max(0, used - baseAllowance);
  const scale = Math.max(allowed, used) || 1;
  const pct = (hours) => (hours / scale) * 100;
  return {
    allowed,
    baseAllowance,
    approvedExtra,
    mandatory,
    other,
    preview,
    used,
    extraNeeded,
    uncovered: Math.max(0, extraNeeded - approvedExtra),
    remaining: allowed - used,
    over: Math.max(0, used - allowed),
    widths: { mandatory: pct(mandatory), other: pct(other), preview: pct(preview), allowedMark: pct(allowed) },
  };
}

/** Courses an Advisor can name as the other half of a restricted pair (Req 64): draft courses and offered mandatory courses. */
export function pairCandidates(mandatoryCourses = [], draftItems = [], excludeCourseId) {
  const byId = new Map();
  draftItems.forEach((item) => {
    if (item.source === 'bachelor_project') return;
    byId.set(String(item.courseId), { value: String(item.courseId), label: `${item.courseCode} (in the draft)` });
  });
  mandatoryCourses.forEach((course) => {
    const id = String(course.courseId);
    if (!byId.has(id) && course.offeredThisTerm) byId.set(id, { value: id, label: `${course.code} - ${course.name} (mandatory)` });
  });
  byId.delete(String(excludeCourseId));
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Query-string update for the request list: empty values are dropped and any filter change goes back to page 1. */
export function updateListQuery(previous, key, value) {
  const next = new URLSearchParams(previous);
  if (value) next.set(key, value); else next.delete(key);
  if (key !== 'page') next.delete('page');
  return next;
}

export function dateRangeError(from, to) {
  return from && to && from > to ? '"Submitted from" must be on or before "Submitted to".' : '';
}

/** In-app way back to the list with the filters the Coordinator came from. */
export function removalListLink(search) {
  return `/coordinator/mandatory-removal-requests${typeof search === 'string' && search.startsWith('?') ? search : ''}`;
}

export const hoursLabel = (hours) => `${hours} ${Math.abs(hours) === 1 ? 'hour' : 'hours'}`;
