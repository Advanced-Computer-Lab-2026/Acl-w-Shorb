/**
 * Live validation for an advising student's draft schedule (Req 79), and the completeness gate
 * that Ready for Student Review (Req 80) and Processing (Req 81) run before changing state.
 *
 * The collector is deliberately pure so the complete rule set can be tested without a database.
 * validateAdvisingSchedule() only loads the academic facts the collector needs.
 */
import * as E from '../constants/index.js';
import {
  CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest,
} from '../models/index.js';
import { findClashes, describeMeeting } from '../utils/timetable.js';
import { liveItems, mandatoryCandidates } from './advisingRules.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const TYPE_LABELS = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };

const idOf = (value) => String(value?._id || value || '');
const studentIdOf = (schedule) => schedule.student?._id || schedule.student;
const issue = (code, message, extra = {}) => ({ code, blocking: true, message, ...extra });

/**
 * What validateAdvisingSchedule() needs populated on a Schedule query. The schedule view, Req 80 and
 * Req 81 all use this, so no caller can leave out a field a rule depends on (e.g. contactHours).
 */
export function populateForValidation(query, session) {
  const options = session ? { session } : undefined;
  return query
    .populate({
      path: 'items.course',
      select: 'code name creditHours contactHours prerequisites',
      populate: { path: 'prerequisites', select: 'code name', options },
      options,
    })
    .populate({ path: 'items.offering', select: 'instructors status term', options })
    .populate({ path: 'items.sections.lecture', options })
    .populate({ path: 'items.sections.tutorial', options })
    .populate({ path: 'items.sections.lab', options });
}

function sectionLabel(item, type, section) {
  return `${item.courseCode} ${section.label || `${TYPE_LABELS[type]} ${section.groupNumber}`}`;
}

/**
 * Returns every issue; no rule short-circuits another rule.
 * `mandatory` is advisingRules.mandatoryCandidates() (Req 61, approved removals already left out).
 * When omitted it is derived from `attempts` + `approvedRemovalCourseIds`, so the draft-building
 * screen and this panel always agree on which courses are mandatory.
 */
export function collectScheduleValidationIssues({
  schedule,
  attempts = [],
  publishedMandatoryCourseIds = [],
  approvedRemovalCourseIds = [],
  mandatory = mandatoryCandidates(attempts, approvedRemovalCourseIds),
}) {
  const issues = [];
  const items = liveItems(schedule);
  const scheduledCourseIds = new Set(items.map((item) => idOf(item.course)));
  const publishedMandatory = new Set(publishedMandatoryCourseIds.map(String));
  const passed = new Set(attempts
    .filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.PASSED)
    .map((attempt) => idOf(attempt.course)));

  // Req 79: an empty draft is not a schedule (e.g. when none of the mandatory courses is offered this term).
  if (!items.length) {
    issues.push(issue(E.VALIDATION_ISSUE_CODES.EMPTY_SCHEDULE, 'The schedule has no courses. Add at least one course.'));
  }

  mandatory.forEach(({ courseId, courseCode }) => {
    if (publishedMandatory.has(String(courseId)) && !scheduledCourseIds.has(String(courseId))) {
      issues.push(issue(
        E.VALIDATION_ISSUE_CODES.MISSING_MANDATORY_COURSE,
        `${courseCode} is mandatory after the student's latest result and is offered this term. Add it before processing.`,
        { course: courseId },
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
      // Every schedule already holds one seat in each of its own sections (Req 22, 76), so this
      // schedule's seat is part of assignedCount: the section is only a problem when it is above capacity.
      if (Number(section.assignedCount || 0) > Number(section.capacity || 0)) {
        issues.push(issue(
          E.VALIDATION_ISSUE_CODES.CAPACITY_EXCEEDED,
          `${label} is over capacity (${section.assignedCount || 0}/${section.capacity || 0}). Choose another slot.`,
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

/**
 * Loads the student's academic facts and returns a fresh validation result for one schedule.
 * The schedule must be populated with populateForValidation(). Queries run one after another, so this
 * is safe inside a transaction (a MongoDB session does not support concurrent operations).
 */
export async function validateAdvisingSchedule(schedule, { session = null } = {}) {
  const student = studentIdOf(schedule);
  const attempts = await CourseAttempt.find({ student })
    .select('course courseCode courseName creditHours academicYear season semesterNumber attemptType result createdAt')
    .session(session)
    .lean();
  // Removal requests belong to one term (Req 64, 69): an approval from another term does not apply.
  const approvedRemovals = await MandatoryCourseRemovalRequest.find({
    student,
    term: schedule.term,
    'decision.status': E.DECISION_STATUS.APPROVED,
  }).select('course').session(session).lean();
  const mandatory = mandatoryCandidates(attempts, approvedRemovals.map((request) => idOf(request.course)));
  const publishedOfferings = mandatory.length
    ? await CourseOffering.find({
      term: schedule.term,
      course: { $in: mandatory.map((candidate) => candidate.courseId) },
      status: E.PUBLICATION_STATUS.PUBLISHED,
    }).select('course').session(session).lean()
    : [];

  const issues = collectScheduleValidationIssues({
    schedule,
    attempts,
    mandatory,
    publishedMandatoryCourseIds: publishedOfferings.map((offering) => idOf(offering.course)),
  });
  return { checkedAt: new Date(), isComplete: issues.length === 0, issues };
}

/**
 * The completeness gate shared by Req 80 and Req 81. `validation` must be a FRESH result from
 * validateAdvisingSchedule(), never the one stored on the schedule (that can be stale, or reset by a
 * reopen, Req 82). MISSING_REQUIRED_SLOT already covers every lecture/tutorial/lab the course's
 * contact hours require. An empty list means the schedule may move on.
 */
export function completenessProblems(schedule, validation, { emptyMessage }) {
  const problems = (validation?.issues || [])
    // The empty-schedule issue is replaced by the caller's own wording (emptyMessage) below.
    .filter((entry) => entry.blocking !== false && entry.code !== E.VALIDATION_ISSUE_CODES.EMPTY_SCHEDULE)
    .map((entry) => entry.message || 'A blocking schedule validation issue remains.');
  if (!liveItems(schedule).length) problems.unshift(emptyMessage);
  return [...new Set(problems)];
}

/** Validates now, stores the result on the (unsaved) schedule so the saved copy is current, and returns the gate's problems. */
export async function checkCompleteness(schedule, { session = null, emptyMessage }) {
  const validation = await validateAdvisingSchedule(schedule, { session });
  schedule.validation = validation;
  return completenessProblems(schedule, validation, { emptyMessage });
}
