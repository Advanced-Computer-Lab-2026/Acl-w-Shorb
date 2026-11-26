import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm,
  CourseAttempt,
  CourseOffering,
  MandatoryCourseRemovalRequest,
  Schedule,
  Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { latestCourseAttemptResults, selectedPlacement } from './courseHistoryService.js';

const COURSE_FIELDS = 'code name creditHours courseType placements offeringSeasons prerequisites isArchived isBachelorProject';

function idOf(value) {
  return String(value?._id || value);
}

export function eligibleCoursesForSchedule({
  student,
  term,
  offerings,
  attempts,
  approvedRemovalCourseIds = [],
  scheduleItems = [],
}) {
  // An in-progress attempt in the draft's own term is this term's enrollment, which the draft itself decides.
  // It must not block the course: otherwise a course removed from a reopened schedule could never be added
  // back. The student's earlier result for that course applies instead (passed stays excluded, failed is a
  // retake). In-progress courses of any other term still block.
  const sameTerm = (attempt) => (attempt.term && term?._id && idOf(attempt.term) === idOf(term._id))
    || (Boolean(term?.academicYear) && attempt.academicYear === term.academicYear && attempt.season === term.season);
  const latestResults = latestCourseAttemptResults((attempts || []).filter((attempt) => !(
    attempt.result === E.ATTEMPT_RESULTS.IN_PROGRESS && sameTerm(attempt)
  )));
  const approvedRemovals = new Set(approvedRemovalCourseIds.map(idOf));
  const selectedCourses = new Set(scheduleItems
    .filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED)
    .map((item) => idOf(item.course)));
  const mandatoryCourses = new Set([...latestResults]
    .filter(([id, result]) => [
      E.ATTEMPT_RESULTS.FAILED,
      E.ATTEMPT_RESULTS.UNATTENDED,
    ].includes(result) && !approvedRemovals.has(id))
    .map(([id]) => id));
  const inProgressCourses = new Set([...latestResults]
    .filter(([, result]) => result === E.ATTEMPT_RESULTS.IN_PROGRESS)
    .map(([id]) => id));
  const applicableMajors = student.major === E.MAJORS.UNDECLARED
    ? ['ALL']
    : ['ALL', student.major];

  return offerings.flatMap((offering) => {
    const course = offering.course;
    if (!course || course.isArchived || course.isBachelorProject
      || offering.status !== E.PUBLICATION_STATUS.PUBLISHED) return [];
    if (!offering.eligibleGroups?.some((group) => (
      applicableMajors.includes(group.major) && group.semester === student.currentSemester
    ))) return [];
    if (!course.offeringSeasons?.includes(term.season)) return [];

    const placement = selectedPlacement(course, student.major);
    if (!placement || placement.semester > student.currentSemester) return [];

    const courseId = idOf(course);
    if (selectedCourses.has(courseId)
      || mandatoryCourses.has(courseId)
      || inProgressCourses.has(courseId)
      || latestResults.get(courseId) === E.ATTEMPT_RESULTS.PASSED) return [];

    const prerequisites = course.prerequisites || [];
    if (prerequisites.some((prerequisite) => latestResults.get(idOf(prerequisite)) !== E.ATTEMPT_RESULTS.PASSED)) {
      return [];
    }

    return [{
      id: courseId,
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      courseType: course.courseType,
      recommendedSemester: placement.semester,
      prerequisites: prerequisites.map((prerequisite) => ({
        code: prerequisite.code,
        name: prerequisite.name,
      })),
    }];
  }).sort((left, right) => left.code.localeCompare(right.code));
}

export async function getEligibleAdvisingCourses(studentId, scheduleId) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  const student = await Student.findById(studentId)
    .select('studentType major currentSemester')
    .lean();
  if (!student) throw httpError(404, 'Student not found.');
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Eligible advising courses are only available for advising students.');
  }

  const schedule = await Schedule.findOne({ _id: scheduleId, student: student._id })
    .select('term kind state items.course items.state')
    .lean();
  if (!schedule) throw httpError(404, 'Schedule not found for this student.');
  if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING || schedule.state !== E.SCHEDULE_STATES.DRAFT) {
    throw httpError(409, 'Eligible courses can only be viewed while building an advising draft.');
  }

  const applicableMajors = student.major === E.MAJORS.UNDECLARED
    ? ['ALL']
    : ['ALL', student.major];
  const [term, attempts, approvedRemovalCourseIds, offerings] = await Promise.all([
    AcademicTerm.findById(schedule.term).select('name season academicYear').lean(),
    CourseAttempt.find({ student: student._id })
      .select('course term academicYear season semesterNumber attemptType result createdAt')
      .lean(),
    MandatoryCourseRemovalRequest.distinct('course', {
      student: student._id,
      term: schedule.term,
      'decision.status': E.DECISION_STATUS.APPROVED,
    }),
    CourseOffering.find({
      term: schedule.term,
      status: E.PUBLICATION_STATUS.PUBLISHED,
      eligibleGroups: {
        $elemMatch: {
          major: { $in: applicableMajors },
          semester: student.currentSemester,
        },
      },
    })
      .populate({
        path: 'course',
        match: { isArchived: false },
        select: COURSE_FIELDS,
        populate: { path: 'prerequisites', select: 'code name' },
      })
      .lean(),
  ]);
  if (!term) throw httpError(404, 'The schedule academic term was not found.');

  return {
    term: { id: String(term._id), name: term.name, season: term.season },
    courses: eligibleCoursesForSchedule({
      student,
      term,
      offerings,
      attempts,
      approvedRemovalCourseIds,
      scheduleItems: schedule.items,
    }),
  };
}
