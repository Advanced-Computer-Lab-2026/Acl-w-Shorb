import * as E from '../constants/index.js';
import { Course, CourseAttempt, Student, TermStanding } from '../models/index.js';
import httpError from '../utils/httpError.js';

const SEASON_ORDER = { winter: 0, spring: 1, summer: 2 };
const ATTEMPT_TYPE_ORDER = {
  [E.ATTEMPT_TYPES.REGULAR]: 0,
  [E.ATTEMPT_TYPES.FIRST_MAKEUP]: 1,
  [E.ATTEMPT_TYPES.SECOND_MAKEUP]: 2,
  [E.ATTEMPT_TYPES.EXIT_EXAM]: 3,
};
const RECOGNIZED_RESULTS = new Set([
  E.ATTEMPT_RESULTS.IN_PROGRESS,
  E.ATTEMPT_RESULTS.PASSED,
  E.ATTEMPT_RESULTS.FAILED,
  E.ATTEMPT_RESULTS.UNATTENDED,
  E.ATTEMPT_RESULTS.TRANSFERRED,
]);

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
  if ([E.ATTEMPT_RESULTS.FAILED, E.ATTEMPT_RESULTS.UNATTENDED].includes(attempt.result)) return 'F';
  const letter = attempt.grade?.letter?.trim();
  const unspecifiedGrades = new Set(['', '-', String.fromCharCode(0x2014), 'N/A', 'NA', 'TBD', 'UNDETERMINED']);
  if (letter && !unspecifiedGrades.has(letter.toUpperCase())) return letter;
  if (attempt.grade?.numeric != null && Number.isFinite(Number(attempt.grade.numeric))) {
    return String(attempt.grade.numeric);
  }
  return 'F';
}

function describeCourse(course, attempt = {}) {
  return {
    code: course?.code || attempt.courseCode || '—',
    name: course?.name || attempt.courseName || '—',
    creditHours: course?.creditHours ?? attempt.creditHours ?? '—',
  };
}

function selectedPlacement(course, major) {
  return course.placements?.find((placement) => placement.major === major)
    || course.placements?.find((placement) => placement.major === 'ALL');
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
export function classifyCourseHistory({ student, attempts, curriculumCourses, attemptCourses = [] }) {
  const coursesById = new Map([...attemptCourses, ...curriculumCourses].map((course) => [String(course._id), course]));
  const attemptsByCourse = new Map();

  attempts.forEach((attempt) => {
    const id = courseId(attempt);
    const current = attemptsByCourse.get(id) || [];
    current.push(attempt);
    attemptsByCourse.set(id, current);
  });

  const categories = { completed: [], inProgress: [], failed: [], notTaken: [] };
  const unclassifiedAttempts = [];

  attemptsByCourse.forEach((courseAttempts, id) => {
    const ordered = [...courseAttempts].sort(compareAttempts);
    const source = coursesById.get(id);
    const active = ordered.filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.IN_PROGRESS);
    const passed = ordered.filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.PASSED);
    const transferred = ordered.filter((attempt) => attempt.result === E.ATTEMPT_RESULTS.TRANSFERRED);
    const failed = ordered.filter((attempt) => [
      E.ATTEMPT_RESULTS.FAILED,
      E.ATTEMPT_RESULTS.UNATTENDED,
    ].includes(attempt.result));
    const latestActive = active[active.length - 1];
    const latestFailed = failed[failed.length - 1];
    const successful = [...passed, ...transferred].sort(compareAttempts);
    const latestSuccessful = successful[successful.length - 1];
    const activeIsLatestOutcome = latestActive
      && (!latestFailed || compareAttempts(latestActive, latestFailed) > 0)
      && (!latestSuccessful || compareAttempts(latestActive, latestSuccessful) > 0);
    const successFollowsFailure = latestSuccessful
      && (!latestFailed || compareAttempts(latestSuccessful, latestFailed) > 0);

    // The Completed tab is the historical transcript: preserve every concluded
    // attempt (including failures) as its own term-and-grade row.
    ordered
      .filter((attempt) => [
        E.ATTEMPT_RESULTS.PASSED,
        E.ATTEMPT_RESULTS.FAILED,
        E.ATTEMPT_RESULTS.UNATTENDED,
        E.ATTEMPT_RESULTS.TRANSFERRED,
      ].includes(attempt.result))
      .forEach((attempt) => {
        categories.completed.push({
          id: attempt._id ? String(attempt._id) : undefined,
          ...describeCourse(source, attempt),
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
        ...describeCourse(source, attempt),
        term: termLabel(attempt),
        attemptType: attempt.attemptType || E.ATTEMPT_TYPES.REGULAR,
        academicYear: attempt.academicYear,
        season: attempt.season,
      });
    } else if (latestFailed && !successFollowsFailure) {
      // An unattended attempt is F-equivalent until a later pass or active repeat.
      const attempt = latestFailed;
      categories.failed.push({
        ...describeCourse(source, attempt),
        term: termLabel(attempt),
        grade: gradeLabel(attempt),
        result: attempt.result,
        attemptType: attempt.attemptType || E.ATTEMPT_TYPES.REGULAR,
        academicYear: attempt.academicYear,
        season: attempt.season,
      });
    }

    ordered.filter((attempt) => !RECOGNIZED_RESULTS.has(attempt.result)).forEach((attempt) => {
      unclassifiedAttempts.push({
        ...describeCourse(source, attempt),
        result: attempt.result,
        term: termLabel(attempt),
      });
    });

  });

  curriculumCourses.forEach((course) => {
    if (attemptsByCourse.has(String(course._id))) return;
    const placement = selectedPlacement(course, student.major);
    if (!placement) return;
    const recommendedSemester = placement.semester;
    const planningStatus = recommendedSemester < student.currentSemester
      ? 'missed'
      : recommendedSemester === student.currentSemester ? 'current' : 'upcoming';
    categories.notTaken.push({
      ...describeCourse(course),
      recommendedSemester,
      prerequisites: (course.prerequisites || []).map((prerequisite) => prerequisite.code).filter(Boolean),
      planningStatus,
    });
  });

  categories.completed.sort(compareCourseTerms);
  categories.inProgress.sort(compareCourseTerms);
  categories.failed.sort(compareCourseTerms);
  categories.notTaken.sort((a, b) => a.code.localeCompare(b.code));

  return { categories, unclassifiedAttempts };
}

export async function getStudentAcademicHistory(authenticatedUserId) {
  const student = await Student.findById(authenticatedUserId)
    .populate('assignedAdvisor', 'fullName')
    .lean();
  if (!student) throw httpError(404, 'Student profile not found');

  const [attempts, termStandings] = await Promise.all([
    CourseAttempt.find({ student: student._id }).lean(),
    TermStanding.find({ student: student._id })
      .select('academicYear season termGpa creditHoursEarned')
      .lean(),
  ]);
  const attemptCourseIds = [...new Set(attempts.map(courseId))];
  const applicableMajors = student.major === E.MAJORS.UNDECLARED
    ? ['ALL']
    : ['ALL', student.major];
  const [attemptCourses, curriculumCourses] = await Promise.all([
    attemptCourseIds.length
      ? Course.find({ _id: { $in: attemptCourseIds } })
        .select('code name creditHours')
        .lean()
      : [],
    Course.find({
      isArchived: false,
      courseType: { $ne: E.COURSE_TYPES.ELECTIVE },
      'placements.major': { $in: applicableMajors },
    })
      .select('code name creditHours placements prerequisites')
      .populate('prerequisites', 'code')
      .lean(),
  ]);

  const { categories, unclassifiedAttempts } = classifyCourseHistory({
    student,
    attempts,
    attemptCourses,
    curriculumCourses,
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
    unclassifiedAttempts,
  };
}
