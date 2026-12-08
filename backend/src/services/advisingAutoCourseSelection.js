/**
 * Pure course auto-fill and explicit course-selection rules for advising auto-scheduling.
 */
import * as E from '../constants/index.js';
import {
  BACHELOR_COMPANION_LIMITS,
  bachelorCompanionProblems,
  liveItems,
  sumHours,
} from './advisingRules.js';

const COURSE_TYPE_PRIORITY = Object.freeze({
  [E.COURSE_TYPES.CORE]: 0,
  [E.COURSE_TYPES.HUMA]: 1,
  [E.COURSE_TYPES.ELECTIVE]: 2,
});
const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

/**
 * Selects courses to add automatically:
 *   1. Offered mandatory courses first (in mandatoryCandidates() order, Req 63).
 *   2. Eligible courses up to the credit-hour allowance, ordered by recommendedSemester,
 *      core -> huma -> elective, student preferred_group interest, then course code.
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
  const offered = offeredCourseIds instanceof Set ? offeredCourseIds : new Set([...offeredCourseIds].map(String));
  const live = liveItems({ items: existingItems });
  const inDraft = new Set(live.map((item) => idOf(item.course)));
  const allowedHours = allowance == null ? null : Number(allowance) + (isProbation ? 0 : Number(approvedExtraHours || 0));
  const creditCap = targetCredits != null && allowedHours != null ? Math.min(allowedHours, Number(targetCredits)) : allowedHours;

  let currentHours = sumHours(live);
  const companions = [...existingCompanionCourses];
  const coursesToAdd = [];
  const skippedCourses = [];

  const companionError = (course) => {
    if (!hasBachelorProject) return null;
    if (isProbation) return 'Probation students cannot take companion courses with the bachelor project.';
    return bachelorCompanionProblems([...companions, course], companionLimits)[0] || null;
  };

  let missedOfferedMandatory = false;
  mandatory.forEach((candidate) => {
    const courseId = idOf(candidate.courseId ?? candidate.course ?? candidate.id);
    const code = candidate.courseCode || candidate.code;
    const name = candidate.courseName || candidate.name || '';
    const creditHours = Number(candidate.creditHours || 0);
    if (inDraft.has(courseId)) return;

    const skip = (reason, countsAsMissed = false) => {
      if (countsAsMissed) missedOfferedMandatory = true;
      skippedCourses.push({ courseId, courseCode: code, courseName: name, source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, reason });
    };
    if (!offered.has(courseId)) return skip('No published offering this term.');
    const compErr = companionError(candidate);
    if (compErr) return skip(compErr, true);
    if (!hasBachelorProject && allowedHours != null && currentHours + creditHours > allowedHours) {
      return skip(`Exceeds the ${allowedHours}-hour credit allowance (${currentHours + creditHours} h).`, true);
    }

    coursesToAdd.push({ courseId, courseCode: code, courseName: name, creditHours, source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true });
    inDraft.add(courseId);
    companions.push(candidate);
    currentHours += creditHours;
    return undefined;
  });

  if (!missedOfferedMandatory && creditCap != null) {
    const preferredIds = new Set(
      (preferences || []).filter((p) => p.kind === 'preferred_group' && p.course).map((p) => idOf(p.course)),
    );
    const ranked = [...eligible]
      .filter((c) => !inDraft.has(idOf(c.id ?? c._id ?? c.courseId)))
      .sort((a, b) => (
        ((a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99))
        || ((COURSE_TYPE_PRIORITY[a.courseType] ?? 9) - (COURSE_TYPE_PRIORITY[b.courseType] ?? 9))
        || ((preferredIds.has(idOf(a.id ?? a._id)) ? 0 : 1) - (preferredIds.has(idOf(b.id ?? b._id)) ? 0 : 1))
        || String(a.code || '').localeCompare(String(b.code || ''))
      ));

    ranked.forEach((course) => {
      if (maxCourses != null && (inDraft.size + coursesToAdd.length) >= Number(maxCourses)) return;
      const courseId = idOf(course.id ?? course._id ?? course.courseId);
      const creditHours = Number(course.creditHours || 0);
      if (currentHours + creditHours > creditCap || companionError(course)) return;
      coursesToAdd.push({ courseId, courseCode: course.code, courseName: course.name || '', creditHours, source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: false });
      inDraft.add(courseId);
      companions.push(course);
      currentHours += creditHours;
    });
  }

  return { coursesToAdd, skippedCourses, projectedSelectedHours: currentHours };
}
