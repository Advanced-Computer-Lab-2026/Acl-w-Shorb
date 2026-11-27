/**
 * Pure advising rules (no database): Reqs 59, 60, 61, 63, 64.
 * Everything here takes plain objects so it can be unit-tested and reused by
 * later features (R70-R79 draft building/validation, R65-R69 removal review).
 */
import * as E from '../constants/index.js';

const idOf = (value) => String(value?._id ?? value);
const upper = (code) => String(code || '').toUpperCase();

/* ------------------------------------------------------------------ */
/* Attempt ordering                                                    */
/* ------------------------------------------------------------------ */
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2 };
const ATTEMPT_TYPE_ORDER = {
  [E.ATTEMPT_TYPES.REGULAR]: 0,
  [E.ATTEMPT_TYPES.FIRST_MAKEUP]: 1,
  [E.ATTEMPT_TYPES.SECOND_MAKEUP]: 2,
  [E.ATTEMPT_TYPES.EXIT_EXAM]: 3,
};

/** Chronological order of two attempts: year, season, makeup stage, then creation time. */
export function compareAttempts(a, b) {
  const key = (x) => [
    Number(String(x.academicYear || '').slice(0, 4)) || 0,
    SEASON_ORDER[x.season] ?? -1,
    ATTEMPT_TYPE_ORDER[x.attemptType || E.ATTEMPT_TYPES.REGULAR] ?? -1,
    new Date(x.createdAt || 0).getTime(),
  ];
  const left = key(a);
  const right = key(b);
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return left[i] - right[i];
  return 0;
}

// Failed and unattended (dropped / not attended) courses are handled the same way in every rule (Req 61, 64,
// bachelor project, exit exam). Unattended only differs in the GPA (never counted) and how it is displayed.
const NOT_PASSED = [E.ATTEMPT_RESULTS.FAILED, E.ATTEMPT_RESULTS.UNATTENDED];
const isConcluded = (a) => a.result !== E.ATTEMPT_RESULTS.IN_PROGRESS;

/** courseId -> attempts sorted oldest first. */
export function attemptsByCourse(attempts = []) {
  const map = new Map();
  attempts.forEach((a) => {
    const key = idOf(a.course);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(a);
  });
  map.forEach((list) => list.sort(compareAttempts));
  return map;
}

export const hasPassed = (list = []) => list.some((a) => a.result === E.ATTEMPT_RESULTS.PASSED);

/* ------------------------------------------------------------------ */
/* Req 59: probation + credit-hour allowance                           */
/* ------------------------------------------------------------------ */

/**
 * GUC scale (lower is better): probation = GPA >= threshold (3.70). The GPA is the rule; the cached
 * academicStanding is only used when no GPA has been calculated yet.
 */
export function isOnProbation(student, probationThreshold = 3.7) {
  if (student?.gpa != null && Number.isFinite(Number(student.gpa))) return Number(student.gpa) >= probationThreshold;
  return student?.academicStanding === E.ACADEMIC_STANDING.PROBATION;
}

/**
 * Req 59: standard allowance by semester (34 / 30 / 28 / 24), 25% less on probation with any decimal
 * rounded UP (34 -> 25.5 -> 26). `bands` and `reductionPercent` come from the settings collection.
 * Returns allowance null when no band covers the semester (semesters 1-2 are not in the sheet).
 */
export function creditAllowance({ currentSemester, isProbation }, { bands = [], reductionPercent = 25 } = {}) {
  const band = bands.find((b) => currentSemester >= b.fromSemester && currentSemester <= b.toSemester);
  if (!band || !Number.isFinite(band.hours)) {
    return {
      defined: false, standardHours: null, isProbation, reductionPercent, allowance: null,
      message: `No standard credit-hour allowance is defined for semester ${currentSemester}.`,
    };
  }
  // Integer arithmetic first so 34 * 75 / 100 = 25.5 is exact, then round up (Req 59).
  const allowance = isProbation ? Math.ceil((band.hours * (100 - reductionPercent)) / 100) : band.hours;
  return { defined: true, standardHours: band.hours, isProbation, reductionPercent, allowance };
}

/* ------------------------------------------------------------------ */
/* Req 61, 63: mandatory courses                                       */
/* ------------------------------------------------------------------ */

/**
 * Failed and unattended courses are mandatory (Req 61): the latest CONCLUDED attempt of the course is
 * failed / unattended and no pass came after it. In-progress attempts are ignored, so a course that is
 * already being repeated in the draft's term stays mandatory for that term's schedule.
 * `approvedRemovalCourseIds` are courses with an approved removal for the term (Req 64, 69).
 *
 * Order (the priority in which they go into the schedule): by the course's SEMESTER, lowest first, failed and
 * unattended mixed. The semester is the student's semester at the course's FIRST recorded attempt
 * (semesterNumber), i.e. its study-plan semester, which stays the same after retakes. Courses without a
 * recorded semester go last. Ties: older latest attempt first, then course code.
 * `kind` (E.ATTEMPT_RESULTS.FAILED / .UNATTENDED) is for the label, `priority` the 1-based position.
 */
export function mandatoryCandidates(attempts = [], approvedRemovalCourseIds = []) {
  const removed = new Set(approvedRemovalCourseIds.map(idOf));
  const result = [];
  attemptsByCourse(attempts).forEach((list, courseId) => {
    const concluded = list.filter(isConcluded);
    const latest = concluded[concluded.length - 1];
    if (!latest || !NOT_PASSED.includes(latest.result) || removed.has(courseId)) return;
    // `list` is oldest first, so this is the semester of the first recorded attempt.
    const semester = list.find((a) => a.semesterNumber != null)?.semesterNumber ?? null;
    result.push({
      courseId,
      courseCode: latest.courseCode,
      courseName: latest.courseName,
      creditHours: latest.creditHours,
      result: latest.result,
      kind: latest.result,
      semester,
      latestAttempt: {
        attemptType: latest.attemptType || E.ATTEMPT_TYPES.REGULAR,
        academicYear: latest.academicYear,
        season: latest.season,
      },
    });
  });
  return result
    .sort((a, b) => (a.semester ?? Infinity) - (b.semester ?? Infinity)
      || compareAttempts(a.latestAttempt, b.latestAttempt)
      || upper(a.courseCode).localeCompare(upper(b.courseCode)))
    .map((candidate, index) => ({ ...candidate, priority: index + 1 }));
}

/** Schedule items that still count (revoked extra-hours items do not). */
export const liveItems = (schedule) => (schedule?.items || [])
  .filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);

export const sumHours = (items) => items.reduce((sum, item) => sum + (Number(item.creditHours) || 0), 0);

export const isBachelorProjectItem = (item) => item.source === E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT;
export const hasBachelorProjectItem = (schedule) => liveItems(schedule).some(isBachelorProjectItem);

/**
 * Credit picture of a draft (Req 59, 63, 73). allowedHours = standard allowance + approved extra hours.
 * Req 60: the bachelor project takes the whole semester allowance (its item's creditHours = the allowance),
 * so every course taken with it is extra hours: extraHoursNeeded is what must come from approved extra
 * hours, uncoveredHours is what is not approved yet (Req 79 blocks processing until it is 0).
 */
export function creditSummary(schedule, allowance) {
  const items = liveItems(schedule);
  const approvedExtraHours = schedule?.credit?.approvedExtraHours || 0;
  const selectedHours = sumHours(items);
  const mandatoryHours = sumHours(items.filter((i) => i.isMandatory));
  const allowedHours = allowance == null ? null : allowance + approvedExtraHours;
  return {
    standardAllowance: allowance,
    approvedExtraHours,
    allowedHours,
    selectedHours,
    mandatoryHours,
    remainingHours: allowedHours == null ? null : allowedHours - selectedHours,
    hasBachelorProject: items.some(isBachelorProjectItem),
    extraHoursNeeded: allowance == null ? null : Math.max(0, selectedHours - allowance),
    uncoveredHours: allowedHours == null ? null : Math.max(0, selectedHours - allowedHours),
  };
}

const PROBATION_NO_COMPANIONS = 'Probation students cannot receive extra hours, so they cannot take any course with the bachelor project (Req 59, 60).';

/**
 * Req 63: mandatory courses consume the allowance first. Returns problems (empty = OK) for adding
 * `newMandatory` (courses with creditHours) to the draft's current items.
 */
export function mandatoryAdditionProblems(schedule, newMandatory, allowedHours, { canReceiveExtraHours = true } = {}) {
  if (allowedHours == null) return ['No credit-hour allowance is defined for this student\'s semester, so hours cannot be checked.'];
  // Req 60: with the bachelor project there are no normal hours left, so a mandatory course is extra hours
  // (it still goes in the draft; Req 79 blocks processing until the extra hours are approved).
  if (hasBachelorProjectItem(schedule)) {
    return canReceiveExtraHours ? []
      : [`${PROBATION_NO_COMPANIONS} Request the removal (deferral) of the mandatory course instead (Req 64).`];
  }
  const items = liveItems(schedule);
  const added = sumHours(newMandatory);
  const mandatoryAfter = sumHours(items.filter((i) => i.isMandatory)) + added;
  if (mandatoryAfter > allowedHours) {
    // Req 59, 83: probation students can never receive extra hours, so do not suggest them.
    return [`Mandatory courses would total ${mandatoryAfter} credit hours, over the ${allowedHours}-hour allowance. `
      + (canReceiveExtraHours
        ? 'Request the removal (deferral) of a mandatory course or approved extra hours first.'
        : 'Request the removal (deferral) of a mandatory course first; probation students cannot receive extra hours.')];
  }
  const totalAfter = sumHours(items) + added;
  if (totalAfter > allowedHours) {
    const optional = items.filter((i) => !i.isMandatory).map((i) => i.courseCode).join(', ');
    return [`Adding these mandatory courses would bring the schedule to ${totalAfter} of ${allowedHours} allowed hours. `
      + `Mandatory courses take priority: remove non-mandatory courses (${optional}) first.`];
  }
  return [];
}

/** Req 63 / 71: non-mandatory additions must fit within the current approved allowance. */
export function eligibleAdditionProblems(schedule, course, allowedHours, { canReceiveExtraHours = true } = {}) {
  if (allowedHours == null) return ['No credit-hour allowance is defined for this student\'s semester, so hours cannot be checked.'];
  if (hasBachelorProjectItem(schedule) && !canReceiveExtraHours) {
    return [`${PROBATION_NO_COMPANIONS} This eligible course cannot be added.`];
  }
  const totalAfter = sumHours(liveItems(schedule)) + sumHours([course]);
  if (totalAfter > allowedHours) {
    const code = course.courseCode || course.code || 'this course';
    return [`Adding ${code} would bring the schedule to ${totalAfter} of ${allowedHours} allowed hours. `
      + (canReceiveExtraHours
        ? 'Request approved extra hours first.'
        : 'Probation students cannot receive extra hours (Req 59).')];
  }
  return [];
}

/**
 * Req 63: "mandatory courses are selected before other courses". Mandatory courses that can be scheduled
 * this term (published offering) but are not in the draft yet. R71 (add eligible course) and R60 must
 * refuse to add any non-mandatory course while this list is not empty.
 */
export function unselectedMandatory(candidates, schedule, offeredCourseIds) {
  const inDraft = new Set(liveItems(schedule).map((i) => idOf(i.course)));
  const offered = new Set([...offeredCourseIds].map(idOf));
  return candidates.filter((c) => offered.has(c.courseId) && !inDraft.has(c.courseId));
}

/* ------------------------------------------------------------------ */
/* Req 59: advising reasons                                            */
/* ------------------------------------------------------------------ */
export const ADVISING_REASON_LABELS = Object.freeze({
  [E.ADVISING_REASONS.PROBATION]: 'Probation',
  [E.ADVISING_REASONS.MORE_THAN_TWO_FAILED]: 'More than two failed courses in a season',
  [E.ADVISING_REASONS.UNATTENDED_COURSES]: 'Unattended courses',
  [E.ADVISING_REASONS.UNDECLARED_MAJOR]: 'Undeclared CS or DMET major',
  [E.ADVISING_REASONS.TRANSFER]: 'Transfer from another major or university',
});

/** Courses whose final outcome in the student's latest concluded season is failed. */
function failedInLatestSeason(attempts) {
  const concluded = attempts.filter(isConcluded);
  if (!concluded.length) return [];
  const last = [...concluded].sort(compareAttempts).pop();
  const inSeason = concluded.filter((a) => a.academicYear === last.academicYear && a.season === last.season);
  const failed = [];
  attemptsByCourse(inSeason).forEach((list) => {
    const final = list[list.length - 1];
    if (final.result === E.ATTEMPT_RESULTS.FAILED) failed.push(final.courseCode);
  });
  return failed;
}

/**
 * Req 59 advising reasons. Probation is always calculated from the GPA (a recorded 'probation' that the
 * GPA no longer supports is dropped). The other reasons are calculated where the data allows it and
 * merged with the reasons recorded on the student (e.g. a transfer recorded by staff).
 */
export function deriveAdvisingReasons(student, attempts = [], { isProbation } = {}) {
  const calculated = new Map();
  if (isProbation) calculated.set(E.ADVISING_REASONS.PROBATION, `GPA ${student.gpa ?? '—'} is at or above the probation threshold`);
  const failed = failedInLatestSeason(attempts);
  if (failed.length > 2) calculated.set(E.ADVISING_REASONS.MORE_THAN_TWO_FAILED, `Failed ${failed.join(', ')} in the latest season`);
  const unattended = [];
  attemptsByCourse(attempts).forEach((list) => {
    const concluded = list.filter(isConcluded);
    const latest = concluded[concluded.length - 1];
    if (latest?.result === E.ATTEMPT_RESULTS.UNATTENDED) unattended.push(latest.courseCode);
  });
  if (unattended.length) calculated.set(E.ADVISING_REASONS.UNATTENDED_COURSES, `Unattended: ${unattended.join(', ')}`);
  if (student.major === E.MAJORS.UNDECLARED) calculated.set(E.ADVISING_REASONS.UNDECLARED_MAJOR, 'Major is not declared yet');
  if (student.transfer?.fromMajor || student.transfer?.fromUniversity) {
    const from = [student.transfer.fromMajor, student.transfer.fromUniversity].filter(Boolean).join(', ');
    calculated.set(E.ADVISING_REASONS.TRANSFER, `Transferred from ${from}`);
  }

  const order = E.values(E.ADVISING_REASONS);
  const recorded = (student.advisingReasons || []).filter((r) => r !== E.ADVISING_REASONS.PROBATION);
  const codes = [...new Set([...calculated.keys(), ...recorded])].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return codes.map((code) => ({
    code,
    label: ADVISING_REASON_LABELS[code] || code,
    source: calculated.has(code) ? 'calculated' : 'recorded',
    detail: calculated.get(code) || null,
  }));
}

/* ------------------------------------------------------------------ */
/* Req 59, 60: bachelor project                                        */
/* ------------------------------------------------------------------ */
export const DEFAULT_BACHELOR_RULES = Object.freeze({
  requiredUpToSemester: 6, maxFailedCoursesAllowed: 2, requireAllEnglish: true,
});

/** The course's study-plan semester for this major (major placement first, then the common 'ALL'). */
export function placementSemester(course, major) {
  const placements = course.placements || [];
  return (placements.find((p) => p.major === major) || placements.find((p) => p.major === 'ALL'))?.semester ?? null;
}

const isEnglish = (course) => course.discipline === E.DISCIPLINES.ENGLISH;

/**
 * Req 59: eligible when every semester 1-6 course and every English course (incl. RPW) is passed.
 * Still eligible with one or two FAILED semester 1-6 courses when all English courses are passed.
 * A course never taken (or only in progress for the first time) is incomplete, not failed; an unattended
 * course counts as failed, like everywhere outside the GPA.
 * Req 59, 60 (TA answer): a probation student is not eligible for the bachelor project at all. The project
 * takes the whole allowance and probation students cannot receive extra hours.
 *   curriculumCourses: the student's major + common courses (no electives, no bachelor project).
 *   isProbation: from isOnProbation() (GPA rule), as in the advising context.
 */
export function bachelorEligibility({
  student, attempts = [], curriculumCourses = [], rules = DEFAULT_BACHELOR_RULES, isProbation = false,
  bachelorProjectCourseIds = [],
}) {
  // A student who has already passed a bachelor project course cannot take it again (Req 59, 60).
  const projectIds = new Set(bachelorProjectCourseIds.map(idOf));
  const passedProject = attempts.find((a) => projectIds.has(idOf(a.course)) && a.result === E.ATTEMPT_RESULTS.PASSED);
  const byCourse = attemptsByCourse(attempts);
  const upTo = rules.requiredUpToSemester ?? 6;
  const maxFailed = rules.maxFailedCoursesAllowed ?? 2;
  const englishMissing = [];
  const failedCourses = [];
  const incompleteCourses = [];

  curriculumCourses.forEach((course) => {
    const semester = placementSemester(course, student.major);
    const english = isEnglish(course);
    if (!english && (semester == null || semester > upTo)) return;
    const list = byCourse.get(idOf(course)) || [];
    if (hasPassed(list)) return;
    if (english && rules.requireAllEnglish !== false) { englishMissing.push(course.code); return; }
    if (list.some((a) => NOT_PASSED.includes(a.result))) failedCourses.push(course.code);
    else incompleteCourses.push(course.code);
  });

  const reasons = [];
  if (passedProject) reasons.push(`Already passed the bachelor project (${passedProject.courseCode})`);
  if (isProbation) reasons.push('Probation students are not eligible for the bachelor project');
  if (englishMissing.length) reasons.push(`English courses not completed: ${englishMissing.sort().join(', ')}`);
  if (incompleteCourses.length) reasons.push(`Semester 1-${upTo} courses not completed: ${incompleteCourses.sort().join(', ')}`);
  if (failedCourses.length > maxFailed) {
    reasons.push(`${failedCourses.length} failed semester 1-${upTo} courses (at most ${maxFailed} allowed): ${failedCourses.sort().join(', ')}`);
  }
  return {
    eligible: reasons.length === 0,
    alreadyPassed: Boolean(passedProject),
    passedProjectCode: passedProject?.courseCode || null,
    onProbation: Boolean(isProbation),
    requiredUpToSemester: upTo,
    maxFailedCoursesAllowed: maxFailed,
    englishComplete: englishMissing.length === 0,
    englishMissing: englishMissing.sort(),
    failedCourses: failedCourses.sort(),
    incompleteCourses: incompleteCourses.sort(),
    reasons,
  };
}

/** Req 60 humanities: German courses, Seminar, Introduction to Management, Project Management. */
export function isHumanities(course) {
  return course?.courseType === E.COURSE_TYPES.HUMA
    || [E.DISCIPLINES.GERMAN, E.DISCIPLINES.SEMINAR].includes(course?.discipline);
}

export const BACHELOR_COMPANION_LIMITS = Object.freeze({ maxCore: 2, maxHumanities: 2, maxTotal: 4 });

/**
 * Req 60: with the bachelor project a student takes at most four other courses: at most two core and
 * two humanities. Every non-humanities course counts against the core limit. `companions` are the
 * courses (with courseType / discipline / code) of the other live items.
 */
export function bachelorCompanionProblems(companions, limits = BACHELOR_COMPANION_LIMITS) {
  const huma = companions.filter(isHumanities);
  const core = companions.filter((c) => !isHumanities(c));
  const problems = [];
  if (companions.length > limits.maxTotal) problems.push(`At most ${limits.maxTotal} courses can be taken with the bachelor project (${companions.length} selected).`);
  if (core.length > limits.maxCore) problems.push(`At most ${limits.maxCore} core courses can be taken with the bachelor project: ${core.map((c) => c.code).join(', ')}.`);
  if (huma.length > limits.maxHumanities) problems.push(`At most ${limits.maxHumanities} humanities can be taken with the bachelor project: ${huma.map((c) => c.code).join(', ')}.`);
  return problems;
}

/* ------------------------------------------------------------------ */
/* Req 64: mandatory-course removal reasons                            */
/* ------------------------------------------------------------------ */
const PAIR_DISCIPLINES = [E.DISCIPLINES.CS, E.DISCIPLINES.MATH, E.DISCIPLINES.PHYSICS];

/** Distinct courses whose final outcome in that academic year + season is failed / unattended. */
function failedCoursesInSeason(attempts, academicYear, season) {
  const inSeason = attempts.filter((a) => isConcluded(a) && a.academicYear === academicYear && a.season === season);
  let count = 0;
  attemptsByCourse(inSeason).forEach((list) => { if (NOT_PASSED.includes(list[list.length - 1].result)) count += 1; });
  return count;
}

/**
 * Req 64 valid cases. Returns problems (empty = the reason fits the student's record):
 *   first_makeup_eligible:  everyone gets a first makeup, so the course is wrongly mandatory while its
 *                           latest attempt is a regular one (no first makeup taken yet).
 *   second_makeup_eligible: latest attempt is a failed first makeup AND the student failed only one or
 *                           two courses that season.
 *   deferral_over_157_hours: completed credit hours > threshold (157).
 *   deferral_restricted_pair: the course and `pairedCourse` are CS / Math / Physics courses that would be
 *                           taken in the same term; when the program lists restricted pairs, the pair
 *                           must be one of them.
 *   other: free text; the Coordinator judges it.
 */
export function removalReasonProblems({
  reason, candidate, attempts = [], student, deferralThreshold = 157,
  course, pairedCourse, pairedInSameTerm = false, restrictedPairs = [],
}) {
  const latest = candidate?.latestAttempt;
  switch (reason) {
    case E.MANDATORY_REMOVAL_REASONS.FIRST_MAKEUP_ELIGIBLE:
      return latest?.attemptType === E.ATTEMPT_TYPES.REGULAR ? []
        : [`${candidate.courseCode} already had a ${String(latest?.attemptType || '').replace('_', ' ')} attempt, so it is not waiting for a first makeup.`];
    case E.MANDATORY_REMOVAL_REASONS.SECOND_MAKEUP_ELIGIBLE: {
      if (latest?.attemptType !== E.ATTEMPT_TYPES.FIRST_MAKEUP) {
        return [`A second makeup follows a failed first makeup; the latest ${candidate.courseCode} attempt is not a first makeup.`];
      }
      const failed = failedCoursesInSeason(attempts, latest.academicYear, latest.season);
      return failed >= 1 && failed <= 2 ? []
        : [`A second makeup is available only with one or two failed courses; the student failed ${failed} that season.`];
    }
    case E.MANDATORY_REMOVAL_REASONS.DEFERRAL_OVER_157_HOURS:
      return (student?.completedCreditHours || 0) > deferralThreshold ? []
        : [`Deferral needs more than ${deferralThreshold} completed credit hours; the student has ${student?.completedCreditHours || 0}.`];
    case E.MANDATORY_REMOVAL_REASONS.DEFERRAL_RESTRICTED_PAIR: {
      if (!pairedCourse) return ['Select the course it would be paired with in the same term.'];
      if (idOf(pairedCourse) === idOf(course)) return ['A course cannot be paired with itself.'];
      const problems = [];
      [course, pairedCourse].forEach((c) => {
        if (!PAIR_DISCIPLINES.includes(c.discipline)) problems.push(`${c.code} is not a CS, Math or Physics course.`);
      });
      if (!pairedInSameTerm) problems.push(`${pairedCourse.code} is not in the student's schedule or mandatory courses for this term.`);
      if (restrictedPairs.length && !restrictedPairs.some((p) => (
        (idOf(p.courseA) === idOf(course) && idOf(p.courseB) === idOf(pairedCourse))
        || (idOf(p.courseA) === idOf(pairedCourse) && idOf(p.courseB) === idOf(course))))) {
        problems.push(`${course.code} and ${pairedCourse.code} are not a restricted pair in the study plan.`);
      }
      return problems;
    }
    case E.MANDATORY_REMOVAL_REASONS.OTHER:
      return [];
    default:
      return [`Reason must be one of: ${E.values(E.MANDATORY_REMOVAL_REASONS).join(', ')}`];
  }
}
