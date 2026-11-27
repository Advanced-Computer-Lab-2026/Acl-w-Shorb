/**
 * Generates a consistent mock transcript for a seeded student:
 *   CourseAttempt  — one per course taken in each past semester (Req 54, 55, 61)
 *   TermStanding   — one per past semester (transcript header, Req 118)
 * and the Student summary fields derived from them (gpa, completedCreditHours,
 * academicStanding, consecutiveProbationSemesters).
 *
 * Failures follow the student's advising reason, so the mandatory-course list
 * (latest attempt failed / unattended) is never empty for those students.
 *
 * Unattended attempts (dropped, or not attended because the student was an advising student that term)
 * have grade U with no numeric value and countsInGpa: false, so they never change the term or cumulative
 * GPA. normaliseAttempt() enforces this for data.js historyCases too.
 */
import * as E from '../constants/index.js';

// GUC scale: 0.7 best, 5.0 worst. D (4.0) is the lowest pass.
const GRADE_SCALE = [
  [0.7, 'A+'], [1.0, 'A'], [1.3, 'A-'], [1.7, 'B+'], [2.0, 'B'], [2.3, 'B-'],
  [2.7, 'C+'], [3.0, 'C'], [3.3, 'C-'], [3.7, 'D+'], [4.0, 'D'],
];
const FAIL = { numeric: 5.0, letter: 'F' };
const UNATTENDED = { letter: 'U' }; // no numeric grade: never part of the GPA

// Deterministic spread around the target GPA so every seed run is identical.
const JITTER = [0, 0.3, -0.3, 0.6, -0.6, 0.15, -0.15];

function passingGrade(target, i) {
  const x = target + JITTER[i % JITTER.length];
  const [numeric, letter] = GRADE_SCALE.reduce((best, g) => (Math.abs(g[0] - x) < Math.abs(best[0] - x) ? g : best));
  return { numeric, letter };
}

/**
 * The term `k` semesters before the current one (k >= 1), alternating
 * Winter / Spring and ignoring Summer. Current term must be Winter or Spring.
 */
function pastTerm(current, k) {
  const startYear = Number(current.academicYear.slice(0, 4));
  const winterIndex = current.season === 'winter' ? 0 : 1; // distance from current to its own Winter
  const stepsBackFromWinter = k - winterIndex;
  const season = stepsBackFromWinter % 2 === 0 ? 'winter' : 'spring';
  const yearsBack = Math.ceil(stepsBackFromWinter / 2);
  const y = startYear - yearsBack;
  return { academicYear: `${y}/${y + 1}`, season };
}

const round2 = (n) => Math.round(n * 100) / 100;
const isUnattended = (attempt) => attempt.result === E.ATTEMPT_RESULTS.UNATTENDED;
/** Unattended attempts never count in the GPA and have no numeric grade (only the letter U). */
const normaliseAttempt = (attempt) => (isUnattended(attempt)
  ? { ...attempt, grade: UNATTENDED, countsInGpa: false }
  : attempt);
const weightedGpa = (attempts) => {
  const counted = attempts.filter((a) => a.countsInGpa && !isUnattended(a) && a.grade?.numeric != null);
  const hours = counted.reduce((s, a) => s + a.creditHours, 0);
  return hours ? round2(counted.reduce((s, a) => s + a.grade.numeric * a.creditHours, 0) / hours) : undefined;
};

/**
 * @param spec      one entry of data.advisingStudents or data.normalStudents
 *                  (uniformGrades: true = every course gets exactly targetGpa, no spread)
 * @param student   the Student document (for _id)
 * @param courses   all Course documents
 * @param current   the current AcademicTerm data
 * @param probationThreshold  GPA at or above which a student is on probation
 */
export function buildHistory({ spec, student, courses, current, probationThreshold }) {
  const majors = spec.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', spec.major];
  // The bachelor project (semester 8) is never generated: no seeded student has taken it yet (Req 59, 60),
  // and semester 8 stays out of the generated past semesters, so existing transcripts do not change.
  const coursesIn = (semester) => courses.filter((c) => c.courseType !== E.COURSE_TYPES.ELECTIVE
    && !c.isBachelorProject
    && c.placements.some((p) => majors.includes(p.major) && p.semester === semester));
  // Past semesters that have catalogue courses (semester 8 = bachelor project only, so it is skipped),
  // plus any semester a student's own historyCases name (e.g. a bachelor project they passed).
  const pastSemesters = Array.from({ length: spec.currentSemester - 1 }, (_, i) => i + 1)
    .filter((semester) => coursesIn(semester).length || (spec.historyCases || []).some((item) => item.semester === semester));
  const lastSemester = pastSemesters[pastSemesters.length - 1];
  const attempts = [];
  const standings = [];
  let consecutiveProbation = 0;
  let gradeIndex = 0;
  const reasons = spec.advisingReasons || []; // normal students have none

  for (const semester of pastSemesters) {
    const taken = coursesIn(semester);
    const when = pastTerm(current, spec.currentSemester - semester);
    const isLast = semester === lastSemester;
    const failCount = isLast && reasons.includes(E.ADVISING_REASONS.MORE_THAN_TWO_FAILED) ? 3 : 0;
    const unattendedCount = isLast && reasons.includes(E.ADVISING_REASONS.UNATTENDED_COURSES) ? 1 : 0;

    const termAttempts = taken.flatMap((course, i) => {
      const historyCase = (spec.historyCases || []).find((item) => (
        item.semester === semester && item.courseCode.toUpperCase() === course.code.toUpperCase()
      ));
      if (historyCase) {
        return historyCase.attempts.map((attempt) => normaliseAttempt({
          student: student._id,
          course: course._id,
          courseCode: course.code,
          courseName: course.name,
          creditHours: course.creditHours,
          ...when,
          semesterNumber: semester,
          countsInGpa: true,
          ...attempt,
        }));
      }

      let result = E.ATTEMPT_RESULTS.PASSED;
      let grade;
      if (i < failCount) { result = E.ATTEMPT_RESULTS.FAILED; grade = FAIL; }
      else if (i < failCount + unattendedCount) { result = E.ATTEMPT_RESULTS.UNATTENDED; grade = UNATTENDED; }
      else { grade = passingGrade(spec.targetGpa, spec.uniformGrades ? 0 : gradeIndex); gradeIndex += 1; }
      return [normaliseAttempt({
        student: student._id,
        course: course._id,
        courseCode: course.code,
        courseName: course.name,
        creditHours: course.creditHours,
        ...when,
        semesterNumber: semester,
        attemptType: E.ATTEMPT_TYPES.REGULAR,
        result,
        grade,
        countsInGpa: true,
      })];
    });
    // A past-semester case for a course outside that semester's catalogue (e.g. an elective taken as
    // extra hours, Req 83) is added to the semester instead of replacing a generated line.
    (spec.historyCases || [])
      .filter((item) => item.semester === semester && !taken.some((c) => c.code.toUpperCase() === item.courseCode.toUpperCase()))
      .forEach((historyCase) => {
        const course = courses.find((item) => item.code.toUpperCase() === historyCase.courseCode.toUpperCase());
        if (!course) throw new Error(`Unknown history-case course "${historyCase.courseCode}"`);
        termAttempts.push(...historyCase.attempts.map((attempt) => normaliseAttempt({
          student: student._id,
          course: course._id,
          courseCode: course.code,
          courseName: course.name,
          creditHours: course.creditHours,
          ...when,
          semesterNumber: semester,
          countsInGpa: true,
          ...attempt,
        })));
      });
    attempts.push(...termAttempts);

    const cumulativeGpa = weightedGpa(attempts);
    const onProbation = cumulativeGpa >= probationThreshold;
    consecutiveProbation = onProbation ? consecutiveProbation + 1 : 0;
    const earned = (list) => list.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED).reduce((s, a) => s + a.creditHours, 0);
    standings.push({
      student: student._id,
      ...when,
      semesterNumber: semester,
      termGpa: weightedGpa(termAttempts),
      cumulativeGpa,
      creditHoursAttempted: termAttempts.reduce((s, a) => s + a.creditHours, 0),
      creditHoursEarned: earned(termAttempts),
      cumulativeCreditHours: earned(attempts),
      standing: onProbation ? E.ACADEMIC_STANDING.PROBATION : E.ACADEMIC_STANDING.GOOD,
      consecutiveProbationCount: consecutiveProbation,
    });
  }

  // Explicit current-term cases exercise active enrollments, which are outside
  // the generated past-semester transcript above.
  (spec.historyCases || []).filter((item) => item.semester === spec.currentSemester).forEach((historyCase) => {
    const course = courses.find((item) => item.code.toUpperCase() === historyCase.courseCode.toUpperCase());
    if (!course) throw new Error(`Unknown history-case course "${historyCase.courseCode}"`);
    historyCase.attempts.forEach((attempt) => attempts.push(normaliseAttempt({
      student: student._id,
      course: course._id,
      courseCode: course.code,
      courseName: course.name,
      creditHours: course.creditHours,
      academicYear: current.academicYear,
      season: current.season,
      semesterNumber: spec.currentSemester,
      countsInGpa: false,
      ...attempt,
    })));
  });

  const last = standings[standings.length - 1];
  return {
    attempts,
    standings,
    summary: {
      gpa: last?.cumulativeGpa,
      completedCreditHours: last?.cumulativeCreditHours || 0,
      academicStanding: last?.standing || E.ACADEMIC_STANDING.GOOD,
      consecutiveProbationSemesters: last?.consecutiveProbationCount || 0,
    },
  };
}
