// Must match TEMPLATE_MAJORS and PUBLICATION_STATUS in the backend (services/scheduleGroupService.js).

// Only normal students follow templates, and they are always CS or DMET.
export const TEMPLATE_MAJORS = Object.freeze([
  { value: 'CS', label: 'CS' },
  { value: 'DMET', label: 'DMET' },
]);

export const TEMPLATE_SEMESTERS = Object.freeze(Array.from({ length: 10 }, (_, i) => i + 1));

export const TEMPLATE_STATUS = Object.freeze({ DRAFT: 'draft', PUBLISHED: 'published' });

/** "CS 5". */
export const cohortLabel = ({ major, semester }) => `${major} ${semester}`;

/** "CS 5 - Group 3", the backend's automatic label. */
export const autoTemplateLabel = (major, semester, groupNumber) => `${major} ${semester} - Group ${groupNumber}`;
