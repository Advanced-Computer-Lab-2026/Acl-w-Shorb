import * as E from '../constants/index.js';
import {
  AcademicTerm,
  Course,
  CourseAttempt,
  MandatoryCourseRemovalRequest,
  Student,
  TermStanding,
} from '../models/index.js';
import httpError from '../utils/httpError.js';

const SEASON_ORDER = { winter: 0, spring: 1, summer: 2 };
const ATTEMPT_TYPE_ORDER = {
  [E.ATTEMPT_TYPES.REGULAR]: 0,
  [E.ATTEMPT_TYPES.FIRST_MAKEUP]: 1,
  [E.ATTEMPT_TYPES.SECOND_MAKEUP]: 2,
  [E.ATTEMPT_TYPES.EXIT_EXAM]: 3,
};
function attemptOrder(attempt) {
  return [
    Number(attempt.academicYear?.slice(0, 4)) || 0,
    SEASON_ORDER[attempt.season] ?? -1,
    attempt.semesterNumber || 0,
    ATTEMPT_TYPE_ORDER[attempt.attemptType] ?? -1,
    new Date(attempt.createdAt || 0).getTime(),
  ];
}

function compareAttempts(a, b) {
  const left = attemptOrder(a);
  const right = attemptOrder(b);
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

function courseId(attempt) {
  return String(attempt.course?._id || attempt.course);
}

function termLabel(attempt) {
  const season = attempt.season ? `${attempt.season[0].toUpperCase()}${attempt.season.slice(1)}` : '';
  const attemptLabel = {
    [E.ATTEMPT_TYPES.FIRST_MAKEUP]: 'Makeup I',
    [E.ATTEMPT_TYPES.SECOND_MAKEUP]: 'Makeup II',
    [E.ATTEMPT_TYPES.EXIT_EXAM]: 'Exit Exam',
  }[attempt.attemptType];
  return [season, attempt.academicYear, attemptLabel].filter(Boolean).join(' ');
}

function gradeLabel(attempt) {
  if (attempt.result === E.ATTEMPT_RESULTS.UNATTENDED) return 'U';
  if (attempt.result === E.ATTEMPT_RESULTS.FAILED) return 'F';
  const letter = attempt.grade?.letter?.trim();
  const unspecifiedGrades = new Set(['', '-', String.fromCharCode(0x2014), 'N/A', 'NA', 'TBD', 'UNDETERMINED']);
  if (letter && !unspecifiedGrades.has(letter.toUpperCase())) return letter;
  if (attempt.grade?.numeric != null && Number.isFinite(Number(attempt.grade.numeric))) {
    return String(attempt.grade.numeric);
  }
  return 'F';
}

function describeAttempt(attempt) {
  // All recorded attempts, including active, failed and unattended ones, use
  // their original snapshot. Missing historical values must not come from today's catalogue.
  return {
    code: attempt.courseCode || '—',
    name: attempt.courseName || '—',
    creditHours: attempt.creditHours ?? '—',
  };
}

export function selectedPlacement(course, major) {
  return course.placements?.find((placement) => placement.major === major)
    || course.placements?.find((placement) => placement.major === 'ALL');
}

function attemptsByCourse(attempts) {
  const grouped = new Map();
  attempts.forEach((attempt) => {
    const id = courseId(attempt);
    const current = grouped.get(id) || [];
    current.push(attempt);
    grouped.set(id, current);
  });
  return grouped;
}

function latestAttemptResult(courseAttempts) {
  return [...courseAttempts].sort(compareAttempts).at(-1)?.result;
}

export function latestCourseAttemptResults(attempts) {
  return new Map([...attemptsByCourse(attempts)]
    .map(([id, courseAttempts]) => [id, latestAttemptResult(courseAttempts)]));
}

function compareCourseTerms(a, b) {
  const aYear = Number(a.academicYear?.slice(0, 4)) || 0;
  const bYear = Number(b.academicYear?.slice(0, 4)) || 0;
  return aYear - bYear
    || (SEASON_ORDER[a.season] ?? -1) - (SEASON_ORDER[b.season] ?? -1)
    || (ATTEMPT_TYPE_ORDER[a.attemptType] ?? -1) - (ATTEMPT_TYPE_ORDER[b.attemptType] ?? -1)
    || a.code.localeCompare(b.code);
}

/** Pure course-level classification shared with the service tests. */
/** ['spring', 'winter'] -> 'Winter, Spring'; no seasons -> '—'. */
export function offeredInLabel(seasons = []) {
  const label = [...new Set(seasons || [])]
    .filter((season) => season in SEASON_ORDER)
    .sort((a, b) => SEASON_ORDER[a] - SEASON_ORDER[b])
    .map((season) => season.charAt(0).toUpperCase() + season.slice(1))
    .join(', ');
  return label || '—';
}

export function classifyCourseHistory({
  student,
  attempts,
  curriculumCourses,
  approvedRemovalCourseIds = [],
}) {
  const approvedRemovals = new Set(approvedRemovalCourseIds.map(String));
  const groupedAttempts = attemptsByCourse(attempts);
  const latestResults = new Map([...groupedAttempts]
    .map(([id, courseAttempts]) => [id, latestAttemptResult(courseAttempts)]));

  const categories = { completed: [], inProgress: [], failed: [], notTaken: [] };

  groupedAttempts.forEach((courseAttempts, id) => {
    const ordered = [...courseAttempts].sort(compareAttempts);
    const active = ordered.filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.IN_PROGRESS);
    const passed = ordered.filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.PASSED);
    const failed = ordered.filter((attempt) => [
      E.ATTEMPT_RESULTS.FAILED,
      E.ATTEMPT_RESULTS.UNATTENDED,
    ].includes(attempt.result));
    const latestActive = active[active.length - 1];
    const latestFailed = failed[failed.length - 1];
    const successful = [...passed].sort(compareAttempts);
    const latestSuccessful = successful[successful.length - 1];
    const latestResult = latestResults.get(id);
    const activeIsLatestOutcome = latestActive && latestResult === E.ATTEMPT_RESULTS.IN_PROGRESS;
    const successFollowsFailure = latestSuccessful && latestResult === E.ATTEMPT_RESULTS.PASSED;

    // The Completed tab is the historical transcript: preserve every concluded
    // attempt (including failures) as its own term-and-grade row.
    ordered
      .filter((attempt) => [
        E.ATTEMPT_RESULTS.PASSED,
        E.ATTEMPT_RESULTS.FAILED,
        E.ATTEMPT_RESULTS.UNATTENDED,
      ].includes(attempt.result))
      .forEach((attempt) => {
        categories.completed.push({
          id: attempt._id ? String(attempt._id) : undefined,
          ...describeAttempt(attempt),
          term: termLabel(attempt),
          grade: gradeLabel(attempt),
          result: attempt.result,
          attemptType: attempt.attemptType || E.ATTEMPT_TYPES.REGULAR,
          academicYear: attempt.academicYear,
          season: attempt.season,
        });
      });

    if (activeIsLatestOutcome) {
      const attempt = latestActive;
      categories.inProgress.push({
        ...describeAttempt(attempt),
        term: termLabel(attempt),
        attemptType: attempt.attemptType || E.ATTEMPT_TYPES.REGULAR,
        academicYear: attempt.academicYear,
        season: attempt.season,
      });
    } else if (latestFailed && !successFollowsFailure && !approvedRemovals.has(id)) {
      // An unattended attempt is F-equivalent until a later pass or active repeat.
      // Approved removals affect the current repeat list, not the historical transcript above.
      const attempt = latestFailed;
      categories.failed.push({
        ...describeAttempt(attempt),
        term: termLabel(attempt),
        grade: gradeLabel(attempt),
        result: attempt.result,
        attemptType: attempt.attemptType || E.ATTEMPT_TYPES.REGULAR,
        academicYear: attempt.academicYear,
        season: attempt.season,
      });
    }

  });

  curriculumCourses.forEach((course) => {
    if (groupedAttempts.has(String(course._id))) return;
    const placement = selectedPlacement(course, student.major);
    if (!placement) return;
    const recommendedSemester = placement.semester;
    const planningStatus = recommendedSemester < student.currentSemester
      ? 'missed'
      : recommendedSemester === student.currentSemester ? 'current' : 'upcoming';
    categories.notTaken.push({
      code: course.code || '—',
      name: course.name || '—',
      creditHours: course.creditHours ?? '—',
      recommendedSemester,
      prerequisites: (course.prerequisites || []).map((prerequisite) => prerequisite.code).filter(Boolean),
      // Req 54: every remaining course shows its offering season, e.g. "Winter, Spring".
      offeredIn: offeredInLabel(course.offeringSeasons),
      planningStatus,
    });
  });

  categories.completed.sort(compareCourseTerms);
  categories.inProgress.sort(compareCourseTerms);
  categories.failed.sort(compareCourseTerms);
  categories.notTaken.sort((a, b) => a.code.localeCompare(b.code));

  return { categories };
}

export async function getStudentAcademicHistory(authenticatedUserId) {
  const student = await Student.findById(authenticatedUserId)
    .populate('assignedAdvisor', 'fullName')
    .lean();
  if (!student) throw httpError(404, 'Student profile not found');

  // An approved removal applies only to the term it was requested for (Reqs 64, 69; TA 2026-11-20): the
  // course is mandatory again when it is taught again, so only the current term's approvals hide it here.
  const currentTerm = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const [attempts, termStandings, approvedRemovalCourseIds] = await Promise.all([
    CourseAttempt.find({ student: student._id }).lean(),
    TermStanding.find({ student: student._id })
      .select('academicYear season termGpa creditHoursEarned')
      .lean(),
    currentTerm
      ? MandatoryCourseRemovalRequest.distinct('course', {
        student: student._id,
        term: currentTerm._id,
        'decision.status': E.DECISION_STATUS.APPROVED,
      })
      : [],
  ]);
  const applicableMajors = student.major === E.MAJORS.UNDECLARED
    ? ['ALL']
    : ['ALL', student.major];
  const curriculumCourses = await Course.find({
    isArchived: false,
    courseType: { $ne: E.COURSE_TYPES.ELECTIVE },
    'placements.major': { $in: applicableMajors },
  })
    .select('code name creditHours placements prerequisites offeringSeasons')
    .populate('prerequisites', 'code')
    .lean();

  const { categories } = classifyCourseHistory({
    student,
    attempts,
    curriculumCourses,
    approvedRemovalCourseIds,
  });

  return {
    student: {
      name: student.fullName,
      id: student.studentId,
      assignedAdvisor: student.assignedAdvisor?.fullName || null,
      major: student.major,
      gpa: student.gpa,
      completedHours: student.completedCreditHours,
      currentSemester: student.currentSemester,
    },
    ...categories,
    semesterSummaries: termStandings.map((standing) => ({
      academicYear: standing.academicYear,
      season: standing.season,
      gpa: standing.termGpa ?? null,
      totalCredits: standing.creditHoursEarned ?? null,
    })),
  };
}
