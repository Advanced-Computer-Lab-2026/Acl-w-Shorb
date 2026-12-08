// Sprint 3 bachelor topic selection (Bachleor.md). Must match the backend's BACHELOR_* constants and bachelorRules.js.

export const CYCLE_STAGES = Object.freeze({
  DRAFT: 'draft', UPCOMING: 'upcoming', OPEN: 'open', RANKING_ONLY: 'ranking_only', CLOSED: 'closed', RELEASED: 'released',
});

// One sentence per stage for staff: what students can do now and what staff can still change (B1, B2).
export const STAGE_EXPLANATIONS = Object.freeze({
  draft: 'Only staff can see this cycle. Add topics, then publish it so students see it from its opening date.',
  upcoming: 'Published. Students can see the topics and act from the opening date.',
  open: 'Students can browse topics, propose their own and rank their choices.',
  ranking_only: 'The proposal deadline has passed. Students can still rank until the ranking deadline.',
  closed: 'Rankings are frozen until the release. You can still add topics, raise capacity and edit descriptions; titles, supervisors, majors, types and locations are locked.',
  released: 'Topics have been assigned. Text and capacity can still be edited; a topic with assigned students can\'t be withdrawn.',
});

export const TOPIC_STATUS_LABELS = Object.freeze({ draft: 'Draft', open: 'Open', withdrawn: 'Withdrawn' });

export const CYCLE_DATE_FIELDS = Object.freeze([
  { name: 'opensAt', label: 'Opens', hint: 'Students can browse, propose and rank from this moment.' },
  { name: 'proposalDeadline', label: 'Proposal deadline', hint: 'Last moment to submit or edit a topic proposal.' },
  { name: 'rankingDeadline', label: 'Ranking deadline', hint: 'Last moment to change a ranking. Must be on or after the proposal deadline.' },
  { name: 'releaseAt', label: 'Release date', hint: 'Topics are assigned and shown to students. Must be before the term starts.' },
]);

export const MAJOR_LABELS = Object.freeze({ CS: 'CS', DMET: 'DMET' });

/** "CS and DMET" */
export const majorsText = (majors = []) => (majors.length === 2 ? `${majors[0]} and ${majors[1]}` : majors.join(', '));

/** "1 seat" / "3 seats" */
export const seatsText = (n) => `${n} ${n === 1 ? 'seat' : 'seats'}`;

export const cyclePath = (id) => `/bachelor/cycles/${id}`;
export const topicPath = (id) => `/bachelor/topics/${id}`;

export const TYPE_OPTIONS = Object.freeze([
  { value: 'research', label: 'Research' }, { value: 'development', label: 'Development' }, { value: 'industry', label: 'Industry' },
]);
export const LOCATION_OPTIONS = Object.freeze([
  { value: 'guc_cairo', label: 'GUC Cairo' }, { value: 'guc_berlin', label: 'GUC Berlin' }, { value: 'company', label: 'Company' },
]);
export const optionLabel = (options, value) => options.find((o) => o.value === value)?.label || value;

export const SORT_OPTIONS = Object.freeze([
  { value: 'title', label: 'Title (A–Z)' }, { value: 'popular', label: 'Most popular first' }, { value: 'least_popular', label: 'Least popular first' },
]);

// B4: the student's result in a recommended course.
export const standingText = (standing) => ({
  passed: standing.letter ? `Passed (${standing.letter})` : 'Passed',
  in_progress: 'Taking it now',
  failed: standing.letter ? `Not passed (${standing.letter})` : 'Not passed',
  not_taken: 'Not taken',
}[standing.status] || '—');

// The same, short, for one line of a topic card: "B+", "in progress", "not passed", "not taken".
export const shortStanding = (standing) => ({
  passed: standing.letter || 'passed', in_progress: 'in progress', failed: 'not passed', not_taken: 'not taken',
}[standing.status] || '');

// B7: the usual StatTiles items for assignment stats (preview and results).
export const assignmentTiles = (stats) => [
  { key: 'students', label: 'Students', value: stats.students },
  { key: 'first', label: 'Got their first choice', value: stats.firstChoice, tone: 'text-emerald-800' },
  { key: 'top3', label: 'Got a top-3 choice', value: stats.topThree },
  { key: 'proposal', label: 'Own proposal', value: stats.proposal },
  { key: 'nopref', label: 'No preference', value: stats.noPreference },
  { key: 'unassigned', label: 'Without a topic', value: stats.unassigned, tone: stats.unassigned ? 'text-maroon' : 'text-ink' },
];

/** "2.00": GPAs always with two decimals; '—' when not recorded. */
export const gpaText = (gpa) => (gpa == null || Number.isNaN(Number(gpa)) ? '—' : Number(gpa).toFixed(2));
