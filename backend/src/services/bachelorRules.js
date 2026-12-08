/**
 * Sprint 3, bachelor topic selection (Bachleor.md). Pure rules, no database: cycle stages and dates (B1),
 * topic fields and what may change in each stage (B2). The services load the data and call these.
 */
import * as E from '../constants/index.js';

const S = E.BACHELOR_CYCLE_STAGES;
const L = E.BACHELOR_LIMITS;

export const CYCLE_STAGE_LABELS = Object.freeze({
  [S.DRAFT]: 'Draft',
  [S.UPCOMING]: 'Upcoming',
  [S.OPEN]: 'Open',
  [S.RANKING_ONLY]: 'Ranking only',
  [S.CLOSED]: 'Closed',
  [S.RELEASED]: 'Released',
});

export const CYCLE_DATE_FIELDS = Object.freeze(['opensAt', 'proposalDeadline', 'rankingDeadline', 'releaseAt']);
export const CYCLE_DATE_LABELS = Object.freeze({
  opensAt: 'Opens',
  proposalDeadline: 'Proposal deadline',
  rankingDeadline: 'Ranking deadline',
  releaseAt: 'Release date',
});

/**
 * B1: the stage follows the dates and the two manual steps (publish, release). Stored nowhere.
 * The stage stays Closed after releaseAt until the release has actually run (B7).
 */
export function cycleStage(cycle, now = new Date()) {
  if (cycle.release?.releasedAt) return S.RELEASED;
  if (!cycle.publishedAt) return S.DRAFT;
  if (now < new Date(cycle.opensAt)) return S.UPCOMING;
  if (now <= new Date(cycle.proposalDeadline)) return S.OPEN;
  if (now <= new Date(cycle.rankingDeadline)) return S.RANKING_ONLY;
  return S.CLOSED;
}

/** True before the ranking deadline (topics may still change freely and rankings are not frozen). */
export const beforeRankingDeadline = (stage) => [S.DRAFT, S.UPCOMING, S.OPEN, S.RANKING_ONLY].includes(stage);

const validDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());

/**
 * B1 date rules: opensAt < proposalDeadline <= rankingDeadline < releaseAt, and the release comes before the
 * bachelor term starts (topics must be known before the term). Returns [{ field, message }].
 */
export function cycleDateProblems(dates, { termStart } = {}) {
  const problems = [];
  CYCLE_DATE_FIELDS.forEach((field) => {
    if (!validDate(dates[field])) problems.push({ field, message: `${CYCLE_DATE_LABELS[field]} must be a valid date and time` });
  });
  if (problems.length) return problems;
  const { opensAt, proposalDeadline, rankingDeadline, releaseAt } = dates;
  if (proposalDeadline <= opensAt) problems.push({ field: 'proposalDeadline', message: 'The proposal deadline must be after the opening date' });
  if (rankingDeadline < proposalDeadline) problems.push({ field: 'rankingDeadline', message: 'The ranking deadline must be on or after the proposal deadline, so a rejected proposal still leaves time to rank' });
  if (releaseAt <= rankingDeadline) problems.push({ field: 'releaseAt', message: 'The release date must be after the ranking deadline' });
  if (termStart && releaseAt >= new Date(termStart)) problems.push({ field: 'releaseAt', message: 'The release date must be before the bachelor term starts' });
  return problems;
}

/** B1 settings: rankCount (default 10) and the optional supervisor limit (null = no limit). */
export function cycleSettingProblems({ rankCount, maxStudentsPerSupervisor }) {
  const problems = [];
  if (!Number.isInteger(rankCount) || rankCount < 1 || rankCount > L.MAX_RANK_COUNT) {
    problems.push({ field: 'rankCount', message: `Topics to rank must be a whole number from 1 to ${L.MAX_RANK_COUNT}` });
  }
  if (maxStudentsPerSupervisor != null
    && (!Number.isInteger(maxStudentsPerSupervisor) || maxStudentsPerSupervisor < 1 || maxStudentsPerSupervisor > L.MAX_SUPERVISOR_LOAD)) {
    problems.push({ field: 'maxStudentsPerSupervisor', message: `The supervisor limit must be a whole number from 1 to ${L.MAX_SUPERVISOR_LOAD}, or empty for no limit` });
  }
  return problems;
}

/** Duplicate check key for titles: case and spacing do not make a title different. */
export const titleKey = (title) => String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export const TOPIC_FIELDS = Object.freeze([
  'title', 'description', 'majors', 'supervisor', 'coSupervisor', 'capacity', 'type', 'location', 'partner', 'skills', 'recommendedCourses',
]);
export const TOPIC_FIELD_LABELS = Object.freeze({
  title: 'Title', description: 'Description', majors: 'Majors', supervisor: 'Supervisor', coSupervisor: 'Co-supervisor',
  capacity: 'Capacity', type: 'Type', location: 'Location', partner: 'Partner', skills: 'Skills',
  recommendedCourses: 'Recommended courses', status: 'Status',
});
// B2: between the ranking deadline and release (and after release) only changes that can't hurt a submitted
// ranking are allowed. Title, supervisor, majors, type and location are what a student ranked.
const LIMITED_FIELDS = Object.freeze(['description', 'coSupervisor', 'partner', 'skills', 'recommendedCourses', 'capacity']);
// An accepted proposal's topic (B5) always belongs to one student of one major.
const PROPOSAL_LOCKED_FIELDS = Object.freeze(['majors', 'capacity']);

const cleanText = (value) => (typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ') : value);
const cleanList = (value) => [...new Set((Array.isArray(value) ? value : String(value ?? '').split(','))
  .map((item) => String(item ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean))];

/**
 * B2 field rules for a topic, on already-shaped values (ids are checked against the database by the service).
 * `fields` limits the check to the fields being saved (a PATCH); omit it to check a whole topic.
 * Returns [{ field, message }].
 */
export function topicFieldProblems(topic, fields = TOPIC_FIELDS) {
  const problems = [];
  const add = (field, message) => problems.push({ field, message });
  const has = (field) => fields.includes(field);

  if (has('title')) {
    const title = cleanText(topic.title) || '';
    if (title.length < L.TITLE_MIN || title.length > L.TITLE_MAX) add('title', `Title must be ${L.TITLE_MIN}–${L.TITLE_MAX} characters`);
  }
  if (has('description')) {
    const description = typeof topic.description === 'string' ? topic.description.trim() : '';
    if (description.length < L.DESCRIPTION_MIN || description.length > L.DESCRIPTION_MAX) {
      add('description', `Description must be ${L.DESCRIPTION_MIN}–${L.DESCRIPTION_MAX} characters`);
    }
  }
  if (has('majors')) {
    const majors = topic.majors || [];
    if (!majors.length) add('majors', 'Choose at least one major');
    else if (majors.some((m) => !E.BACHELOR_MAJORS.includes(m))) add('majors', `Majors must be ${E.BACHELOR_MAJORS.join(' or ')}`);
  }
  if (has('supervisor') && !topic.supervisor) add('supervisor', 'Choose a supervisor');
  if (has('capacity') && (!Number.isInteger(topic.capacity) || topic.capacity < 1 || topic.capacity > L.MAX_CAPACITY)) {
    add('capacity', `Capacity must be a whole number from 1 to ${L.MAX_CAPACITY}`);
  }
  if (has('type') && !E.values(E.BACHELOR_TOPIC_TYPES).includes(topic.type)) add('type', 'Choose research, development or industry');
  if (has('location') && !E.values(E.BACHELOR_TOPIC_LOCATIONS).includes(topic.location)) add('location', 'Choose GUC Cairo, GUC Berlin or Company');
  // The partner is checked whenever the type, location or partner is saved, since any of them can make it required.
  if (has('partner') || has('type') || has('location')) {
    const partner = cleanText(topic.partner) || '';
    const needsPartner = topic.type === E.BACHELOR_TOPIC_TYPES.INDUSTRY || topic.location === E.BACHELOR_TOPIC_LOCATIONS.COMPANY;
    if (needsPartner && !partner) add('partner', 'Name the partner company for an industry or company topic');
    if (partner.length > L.PARTNER_MAX) add('partner', `Partner must be ${L.PARTNER_MAX} characters or fewer`);
  }
  if (has('skills')) {
    const skills = topic.skills || [];
    if (skills.length > L.MAX_SKILLS) add('skills', `At most ${L.MAX_SKILLS} skills`);
    if (skills.some((s) => s.length > L.SKILL_MAX)) add('skills', `Each skill must be ${L.SKILL_MAX} characters or fewer`);
  }
  if (has('recommendedCourses') && (topic.recommendedCourses || []).length > L.MAX_RECOMMENDED_COURSES) {
    add('recommendedCourses', `At most ${L.MAX_RECOMMENDED_COURSES} recommended courses`);
  }
  return problems;
}

/** Trims text and de-duplicates lists the way they are stored. */
export function cleanTopicValues(input) {
  const out = { ...input };
  ['title', 'partner'].forEach((f) => { if (f in out) out[f] = cleanText(out[f]) || (f === 'partner' ? '' : out[f]); });
  if ('description' in out && typeof out.description === 'string') out.description = out.description.trim();
  if ('skills' in out) out.skills = cleanList(out.skills);
  // Sorted, so ['DMET', 'CS'] and ['CS', 'DMET'] are the same value (no false "changed").
  if ('majors' in out) out.majors = cleanList(cleanList(out.majors).map((m) => m.toUpperCase())).sort();
  return out;
}

/**
 * B2: what a Coordinator / Admin may do with a topic in the cycle's current stage.
 *   editable    fields that may change
 *   capacity    'any' | 'raise' (closed window) | 'not_below_assigned' (after release)
 *   statuses    status changes allowed: draft -> open (publish), open -> draft (unpublish)
 *   canWithdraw / canRestore / canDelete
 * `ranked` = how many current rankings hold the topic; `assignedCount` = students assigned to it.
 */
export function topicPermissions({ stage, topic, ranked = 0, assignedCount = 0, supervisorInactive = false }) {
  const released = stage === S.RELEASED;
  const open = beforeRankingDeadline(stage);
  const withdrawn = topic.status === E.BACHELOR_TOPIC_STATUS.WITHDRAWN;
  const proposal = topic.source === E.BACHELOR_TOPIC_SOURCES.PROPOSAL;

  let editable = withdrawn ? [] : [...(open ? TOPIC_FIELDS : LIMITED_FIELDS)];
  if (proposal) editable = editable.filter((f) => !PROPOSAL_LOCKED_FIELDS.includes(f));
  // Exception to the lock (B9): an inactive supervisor can always be replaced.
  if (!withdrawn && supervisorInactive && !editable.includes('supervisor')) editable.push('supervisor');

  const statuses = [];
  if (!withdrawn && topic.status === E.BACHELOR_TOPIC_STATUS.DRAFT) statuses.push(E.BACHELOR_TOPIC_STATUS.OPEN);
  // Unpublishing a topic someone ranked would silently empty their choice: withdraw it instead (notifies them).
  if (open && topic.status === E.BACHELOR_TOPIC_STATUS.OPEN && !ranked && !proposal) statuses.push(E.BACHELOR_TOPIC_STATUS.DRAFT);

  return {
    editable,
    capacity: open ? 'any' : (released ? 'not_below_assigned' : 'raise'),
    statuses,
    // Proposal topics leave through revoke (B5), never through withdraw.
    canWithdraw: !withdrawn && !proposal && (open || (released && assignedCount === 0)),
    canRestore: withdrawn && !proposal && open,
    canDelete: topic.status === E.BACHELOR_TOPIC_STATUS.DRAFT && !proposal && !ranked && assignedCount === 0 && !released,
  };
}

/** Why a set of changes is not allowed by `topicPermissions` (empty = allowed). */
export function topicChangeProblems(permissions, topic, changes, { assignedCount = 0 } = {}) {
  const problems = [];
  Object.keys(changes).filter((f) => TOPIC_FIELDS.includes(f)).forEach((field) => {
    if (!permissions.editable.includes(field)) {
      problems.push({ field, message: `${TOPIC_FIELD_LABELS[field]} can no longer be changed` });
    }
  });
  if ('capacity' in changes && permissions.editable.includes('capacity')) {
    if (permissions.capacity === 'raise' && changes.capacity < topic.capacity) {
      problems.push({ field: 'capacity', message: `Capacity can only be raised after the ranking deadline (now ${topic.capacity})` });
    }
    if (permissions.capacity === 'not_below_assigned' && changes.capacity < assignedCount) {
      problems.push({ field: 'capacity', message: `${assignedCount} student${assignedCount === 1 ? ' is' : 's are'} assigned, so capacity can't go below ${assignedCount}` });
    }
  }
  if ('status' in changes && changes.status !== topic.status && !permissions.statuses.includes(changes.status)) {
    problems.push({
      field: 'status',
      message: changes.status === E.BACHELOR_TOPIC_STATUS.DRAFT
        ? 'This topic is in students\' rankings or the ranking deadline has passed: withdraw it instead of moving it back to draft'
        : 'This topic\'s status can\'t be changed now',
    });
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* B4: what students see                                                */
/* ------------------------------------------------------------------ */

/** Students see topics from the opening date on (B1); before it, only the cycle's dates. */
export const studentTopicsVisible = (stage) => [S.OPEN, S.RANKING_ONLY, S.CLOSED, S.RELEASED].includes(stage);

/**
 * B4: a student sees the open topics of their own major. An accepted proposal's topic is hidden from every other
 * student (decision 14) and shown to its author.
 */
export function studentCanSeeTopic(topic, student) {
  if (topic.status !== E.BACHELOR_TOPIC_STATUS.OPEN) return false;
  if (!(topic.majors || []).includes(student.major)) return false;
  if (topic.source === E.BACHELOR_TOPIC_SOURCES.PROPOSAL) return String(topic.reservedFor) === String(student._id);
  return true;
}

const ATTEMPT_ORDER = (a) => `${a.academicYear}-${['winter', 'spring', 'summer'].indexOf(a.season)}-${a.attemptType === 'regular' ? 0 : 1}`;

/**
 * B4: the student's result in one recommended course, from all their attempts of it:
 *   passed       best passed grade (lowest numeric on the GUC scale)
 *   in_progress  taking it now
 *   failed       latest concluded attempt failed / unattended and never passed
 *   not_taken    no attempt
 */
export function courseStanding(attempts = []) {
  const passed = attempts.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED);
  if (passed.length) {
    const best = passed.reduce((b, a) => ((a.grade?.numeric ?? 9) < (b.grade?.numeric ?? 9) ? a : b));
    return { status: 'passed', letter: best.grade?.letter || null, numeric: best.grade?.numeric ?? null };
  }
  if (attempts.some((a) => a.result === E.ATTEMPT_RESULTS.IN_PROGRESS)) return { status: 'in_progress', letter: null, numeric: null };
  if (attempts.length) {
    const latest = [...attempts].sort((a, b) => ATTEMPT_ORDER(a).localeCompare(ATTEMPT_ORDER(b))).at(-1);
    return { status: 'failed', letter: latest.grade?.letter || null, numeric: null };
  }
  return { status: 'not_taken', letter: null, numeric: null };
}

/** The id of a cycle's term, whether `term` is an id or a populated term document. */
export const cycleTermId = (cycle) => cycle?.term?._id ?? cycle?.term ?? null;

/* ------------------------------------------------------------------ */
/* B5: proposals, B6: ranking                                           */
/* ------------------------------------------------------------------ */

/** B5: proposals can be submitted, edited and withdrawn only while the cycle is Open (opensAt to proposalDeadline). */
export const proposalsOpen = (stage) => stage === S.OPEN;
/** B6: rankings can be changed from opensAt until rankingDeadline. */
export const rankingOpen = (stage) => [S.OPEN, S.RANKING_ONLY].includes(stage);

/** B6: a topic a student may rank: open, in their major, a catalogue topic (never a reserved proposal topic). */
export const rankableForStudent = (topic, student) => topic.status === E.BACHELOR_TOPIC_STATUS.OPEN
  && (topic.majors || []).includes(student.major)
  && topic.source !== E.BACHELOR_TOPIC_SOURCES.PROPOSAL;

/** B6: how many topics make a complete ranking: rankCount, or fewer when fewer topics can be ranked. */
export const requiredRankCount = (rankCount, rankableCount) => Math.min(rankCount, rankableCount);

/**
 * B6: problems with a ranking the student wants to save (empty = fine). `rankableIds` = ids the student may rank.
 * A partial list is allowed; an empty list clears the ranking.
 */
export function rankingProblems(topicIds, { rankableIds, rankCount }) {
  if (!Array.isArray(topicIds)) return ['Send the ranking as a list of topics.'];
  const ids = topicIds.map(String);
  const problems = [];
  if (new Set(ids).size !== ids.length) problems.push('A topic can be ranked only once.');
  const limit = requiredRankCount(rankCount, rankableIds.size);
  if (ids.length > limit) problems.push(`You can rank at most ${limit} topics.`);
  const unknown = ids.filter((id) => !rankableIds.has(id));
  if (unknown.length) problems.push(`${unknown.length === 1 ? 'One topic is' : `${unknown.length} topics are`} no longer open to you. Reload the page to see the current topics.`);
  return problems;
}

export const PROPOSAL_FIELDS = Object.freeze(['title', 'description', 'supervisor', 'type', 'location', 'partner', 'skills', 'motivation']);

/** B5 field rules: the topic rules for the shared fields, plus the motivation. Returns [{ field, message }]. */
export function proposalFieldProblems(proposal, fields = PROPOSAL_FIELDS) {
  const shared = fields.filter((f) => TOPIC_FIELDS.includes(f));
  const problems = topicFieldProblems(proposal, shared);
  if (fields.includes('motivation')) {
    const motivation = typeof proposal.motivation === 'string' ? proposal.motivation.trim() : '';
    if (motivation.length < L.MOTIVATION_MIN || motivation.length > L.MOTIVATION_MAX) {
      problems.push({ field: 'motivation', message: `Motivation must be ${L.MOTIVATION_MIN}–${L.MOTIVATION_MAX} characters` });
    }
  }
  return problems;
}

/** B5: one reason a Coordinator can't accept, or null. `supervisorLoad` = students the supervisor already has (accepted proposals). */
export function acceptProblem({ stage, eligible, supervisorActive, supervisorLoad, maxStudentsPerSupervisor }) {
  if (stage === S.RELEASED) return 'The cycle has been released, so proposals can no longer be accepted.';
  if (!eligible) return 'The student no longer takes part in this cycle.';
  if (!supervisorActive) return 'The proposed supervisor is no longer active. Reject it, or ask the student for another supervisor.';
  if (maxStudentsPerSupervisor != null && supervisorLoad + 1 > maxStudentsPerSupervisor) {
    return `The supervisor already has ${supervisorLoad} of ${maxStudentsPerSupervisor} students allowed in this cycle.`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* B7: release                                                          */
/* ------------------------------------------------------------------ */

/**
 * Why a release can't run now (null = it can). `auto` = the release job (needs releaseAt passed); otherwise
 * "Release now" by the Coordinator (needs the ranking deadline passed). Pending proposals always block it.
 */
export function releaseProblem({ cycle, stage, pendingProposals = 0, auto = false, now = new Date() }) {
  if (stage === S.RELEASED) return 'This cycle has already been released.';
  if (!cycle.publishedAt) return 'Publish the cycle first.';
  if (auto && new Date(cycle.releaseAt) > now) return 'The release date has not come yet.';
  if (!auto && stage !== S.CLOSED) return 'Topics can be released only after the ranking deadline.';
  if (pendingProposals > 0) {
    return `${pendingProposals} topic ${pendingProposals === 1 ? 'proposal is' : 'proposals are'} still waiting for a decision. Accept or reject ${pendingProposals === 1 ? 'it' : 'them'} first.`;
  }
  return null;
}
