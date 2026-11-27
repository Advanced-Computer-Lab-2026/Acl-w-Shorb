// Must match TEMPLATE_MAJORS and PUBLICATION_STATUS in the backend (services/scheduleGroupService.js).

// Only normal students follow templates, and they are always CS or DMET.
export const TEMPLATE_MAJORS = Object.freeze([
  { value: 'CS', label: 'CS' },
  { value: 'DMET', label: 'DMET' },
]);

export const TEMPLATE_SEMESTERS = Object.freeze(Array.from({ length: 10 }, (_, i) => i + 1));

/**
 * The semesters a term teaches: odd ones (1, 3, ... 9) in Winter, even ones (2, 4, ... 10) in Spring, any in
 * Summer or an unknown season. A team decision for the template pages' pickers (2026-11-27), not a rule in
 * the requirements, so the backend does not enforce it.
 */
export const semestersForSeason = (season) => {
  if (season === 'winter') return TEMPLATE_SEMESTERS.filter((s) => s % 2 === 1);
  if (season === 'spring') return TEMPLATE_SEMESTERS.filter((s) => s % 2 === 0);
  return TEMPLATE_SEMESTERS;
};

export const TEMPLATE_STATUS =Object.freeze({ DRAFT: 'draft', PUBLISHED: 'published' });

/** "CS 5". */
export const cohortLabel = ({ major, semester }) => `${major} ${semester}`;

/** "CS 5 - Group 3", the backend's automatic label. */
export const autoTemplateLabel = (major, semester, groupNumber) => `${major} ${semester} - Group ${groupNumber}`;
