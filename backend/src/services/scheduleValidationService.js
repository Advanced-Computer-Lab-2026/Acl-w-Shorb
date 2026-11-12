/**
 * Live validation for an advising student's draft schedule (Req 79).
 *
 * The collector is deliberately pure so the complete rule set can be tested without a database.
 * validateAdvisingSchedule() only loads the academic facts the collector needs.
 */
import * as E from '../constants/index.js';
import {
  CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest,
} from '../models/index.js';
import { findClashes, describeMeeting } from '../utils/timetable.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const TYPE_LABELS = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2 };
const ATTEMPT_TYPE_ORDER = {
  [E.ATTEMPT_TYPES.REGULAR]: 0,
  [E.ATTEMPT_TYPES.FIRST_MAKEUP]: 1,
  [E.ATTEMPT_TYPES.SECOND_MAKEUP]: 2,
  [E.ATTEMPT_TYPES.EXIT_EXAM]: 3,
};

const idOf = (value) => String(value?._id || value || '');
const activeItems = (schedule) => (schedule.items || [])
  .filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
const issue = (code, message, extra = {}) => ({ code, blocking: true, message, ...extra });

function attemptOrder(attempt) {
  return [
    Number(attempt.academicYear?.slice(0, 4)) || 0,
    SEASON_ORDER[attempt.season] ?? -1,
    attempt.semesterNumber || 0,
    ATTEMPT_TYPE_ORDER[attempt.attemptType] ?? -1,
    new Date(attempt.createdAt || 0).getTime(),
  ];
}

function isLaterAttempt(left, right) {
  const a = attemptOrder(left);
  const b = attemptOrder(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index];
  }
  return false;
}

function latestAttempts(attempts) {
  const latest = new Map();
  attempts.forEach((attempt) => {
    const courseId = idOf(attempt.course);
    if (courseId && (!latest.has(courseId) || isLaterAttempt(attempt, latest.get(courseId)))) {
      latest.set(courseId, attempt);
    }
  });
  return latest;
}

function sectionLabel(item, type, section) {
  return `${item.courseCode} ${section.label || `${TYPE_LABELS[type]} ${section.groupNumber}`}`;
}

/** Returns every issue; no rule short-circuits another rule. */
export function collectScheduleValidationIssues({
  schedule,
  attempts = [],
  publishedMandatoryCourseIds = [],
  approvedRemovalCourseIds = [],
}) {
  const issues = [];
  const items = activeItems(schedule);
  const scheduledCourseIds = new Set(items.map((item) => idOf(item.course)));
  const approvedRemovals = new Set(approvedRemovalCourseIds.map(String));
  const publishedMandatory = new Set(publishedMandatoryCourseIds.map(String));
  const latest = latestAttempts(attempts.filter((attempt) => attempt.result !== E.ATTEMPT_RESULTS.IN_PROGRESS));
  const passed = new Set(attempts
    .filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.PASSED)
    .map((attempt) => idOf(attempt.course)));

  latest.forEach((attempt, courseId) => {
    const isMandatory = [E.ATTEMPT_RESULTS.FAILED, E.ATTEMPT_RESULTS.UNATTENDED].includes(attempt.result);
    if (isMandatory && publishedMandatory.has(courseId)
      && !approvedRemovals.has(courseId) && !scheduledCourseIds.has(courseId)) {
      issues.push(issue(
        E.VALIDATION_ISSUE_CODES.MISSING_MANDATORY_COURSE,
        `${attempt.courseCode} is mandatory after the student's latest result and is offered this term. Add it before processing.`,
        { course: attempt.course?._id || attempt.course },
      ));
    }
  });

  const blocks = [];
  items.forEach((item) => {
    const course = item.course;
    const offering = item.offering;
    COMPONENTS.forEach((type) => {
      const required = Number(course?.contactHours?.[type] || 0) > 0;
      const section = item.sections?.[type];
      if (required && !section) {
        issues.push(issue(
          E.VALIDATION_ISSUE_CODES.MISSING_REQUIRED_SLOT,
          `${item.courseCode} needs a ${TYPE_LABELS[type]} slot. Choose one before processing.`,
          { course: course?._id || item.course },
        ));
      }
      if (!section) return;
      const label = sectionLabel(item, type, section);
      blocks.push({ label, meetings: section.meetings || [], course: course?._id || item.course, section: section._id });
      if (Number(section.assignedCount || 0) >= Number(section.capacity || 0)) {
        issues.push(issue(
          E.VALIDATION_ISSUE_CODES.CAPACITY_EXCEEDED,
          `${label} has no remaining seats (${section.assignedCount || 0}/${section.capacity || 0}). Choose another slot.`,
          { course: course?._id || item.course, section: section._id },
        ));
      }
    });

    if (!offering || offering.status !== E.PUBLICATION_STATUS.PUBLISHED
      || (offering.term && idOf(offering.term) !== idOf(schedule.term))) {
      issues.push(issue(
        E.VALIDATION_ISSUE_CODES.UNPUBLISHED_OFFERING,
        `${item.courseCode} does not have a published offering for this term. Replace or remove it.`,
        { course: course?._id || item.course },
      ));
    }

    (course?.prerequisites || []).forEach((prerequisite) => {
      const prerequisiteId = idOf(prerequisite);
      if (!passed.has(prerequisiteId)) {
        issues.push(issue(
          E.VALIDATION_ISSUE_CODES.PREREQUISITE_NOT_MET,
          `${item.courseCode} requires ${prerequisite.code || 'a prerequisite course'} that the student has not passed.`,
          { course: course?._id || item.course },
        ));
      }
    });
  });

  findClashes(blocks).forEach(({ first, second, meeting }) => {
    issues.push(issue(
      E.VALIDATION_ISSUE_CODES.TIMETABLE_CLASH,
      `${first.label} clashes with ${second.label} on ${describeMeeting(meeting)}. Choose a different slot.`,
      { course: first.course, section: first.section },
    ));
  });

  const selectedHours = items.reduce((sum, item) => sum + Number(item.creditHours || 0), 0);
  const standardAllowance = schedule.credit?.standardAllowance;
  const approvedExtraHours = Number(schedule.credit?.approvedExtraHours || 0);
  if (standardAllowance == null || !Number.isFinite(Number(standardAllowance))) {
    issues.push(issue(
      E.VALIDATION_ISSUE_CODES.CREDIT_HOURS_EXCEEDED,
      'No allowed credit-hour limit is recorded for this schedule. Set the allowance before processing.',
    ));
  } else {
    const allowedHours = Number(standardAllowance) + approvedExtraHours;
    if (selectedHours > allowedHours) {
      issues.push(issue(
        E.VALIDATION_ISSUE_CODES.CREDIT_HOURS_EXCEEDED,
        `${selectedHours} credit hours are selected, but only ${allowedHours} are allowed${approvedExtraHours ? ` (${approvedExtraHours} approved extra)` : ''}.`,
      ));
    }
  }

  return issues;
}

/** Loads the student's academic facts and returns a fresh validation result for one schedule. */
export async function validateAdvisingSchedule(schedule) {
  const attempts = await CourseAttempt.find({ student: schedule.student })
    .select('course courseCode academicYear season semesterNumber attemptType result createdAt').lean();
  const latest = latestAttempts(attempts.filter((attempt) => attempt.result !== E.ATTEMPT_RESULTS.IN_PROGRESS));
  const mandatoryCourseIds = [...latest.entries()]
    .filter(([, attempt]) => [E.ATTEMPT_RESULTS.FAILED, E.ATTEMPT_RESULTS.UNATTENDED].includes(attempt.result))
    .map(([courseId]) => courseId);
  const [publishedOfferings, approvedRemovals] = await Promise.all([
    CourseOffering.find({
      term: schedule.term,
      course: { $in: mandatoryCourseIds },
      status: E.PUBLICATION_STATUS.PUBLISHED,
    }).select('course').lean(),
    MandatoryCourseRemovalRequest.find({
      student: schedule.student,
      'decision.status': E.DECISION_STATUS.APPROVED,
    }).select('course').lean(),
  ]);
  const issues = collectScheduleValidationIssues({
    schedule,
    attempts,
    publishedMandatoryCourseIds: publishedOfferings.map((offering) => idOf(offering.course)),
    approvedRemovalCourseIds: approvedRemovals.map((request) => idOf(request.course)),
  });
  return { checkedAt: new Date(), isComplete: issues.length === 0, issues };
}

