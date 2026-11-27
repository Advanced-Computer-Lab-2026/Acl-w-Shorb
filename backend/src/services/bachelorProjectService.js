/**
 * Req 60: which term a Winter / Spring bachelor project goes in, and how the courses already in a draft fit the
 * companion limits (at most two core and two humanities with the project). Used by the advising profile (to show
 * the check before anyone presses Add) and by advisingDraftService (to register and add the project).
 */
import * as E from '../constants/index.js';
import { AcademicTerm, Course } from '../models/index.js';
import { bachelorCompanionProblems, isHumanities, liveItems } from './advisingRules.js';

const nextAcademicYear = (academicYear) => {
  const [first] = String(academicYear).split('/').map(Number);
  return `${first + 1}/${first + 2}`;
};

/**
 * The term the project would be taken in for a season: the current term when it is that season, otherwise the
 * next one in order (Winter 2026/2027 -> Spring 2026/2027; Spring or Summer 2026/2027 -> Winter/Spring 2027/2028).
 * null when that term has not been created yet.
 */
export async function bachelorTermFor(currentTerm, season) {
  if (currentTerm.season === season) return currentTerm;
  const sameYear = currentTerm.season === E.SEASONS.WINTER && season === E.SEASONS.SPRING;
  const academicYear = sameYear ? currentTerm.academicYear : nextAcademicYear(currentTerm.academicYear);
  return AcademicTerm.findOne({ academicYear, season });
}

/** Winter and Spring, each with the term the project would go in (for the season choice). */
export async function bachelorSeasonTerms(currentTerm) {
  return Promise.all([E.SEASONS.WINTER, E.SEASONS.SPRING].map(async (season) => {
    const term = await bachelorTermFor(currentTerm, season);
    return {
      season,
      termId: term?._id ?? null,
      termName: term?.name ?? null,
      isCurrent: currentTerm.season === season,
    };
  }));
}

/** The draft's courses other than the project, split into core and humanities, with any limit problems. */
export async function draftCompanions(schedule, limits) {
  const ids = liveItems(schedule)
    .filter((item) => item.source !== E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT)
    .map((item) => item.course);
  const courses = ids.length
    ? await Course.find({ _id: { $in: ids } }).select('code name courseType discipline').lean()
    : [];
  const view = (course) => ({ code: course.code, name: course.name });
  return {
    core: courses.filter((course) => !isHumanities(course)).map(view),
    humanities: courses.filter(isHumanities).map(view),
    problems: bachelorCompanionProblems(courses, limits),
  };
}

/** The stored registration for a later term (Req 60), with the term's name; null when there is none. */
export async function registrationView(registration) {
  if (!registration?.term) return null;
  const term = await AcademicTerm.findById(registration.term).select('name').lean();
  return {
    termId: registration.term,
    termName: term?.name ?? null,
    season: registration.season,
    registeredAt: registration.registeredAt ?? null,
    registeredBy: registration.registeredBy?.fullName ?? null,
  };
}
