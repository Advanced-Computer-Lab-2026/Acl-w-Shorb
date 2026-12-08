/**
 * Sprint 3 B1 (Bachleor.md): bachelor cycles. The Coordinator creates, edits, publishes and deletes them;
 * the Admin can read them (to reach the topic pages). The stage is computed (bachelorRules.cycleStage).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  BachelorCycle, BachelorProposal, BachelorRanking, BachelorTopic, Course, Instructor,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import {
  CYCLE_DATE_FIELDS, CYCLE_STAGE_LABELS, beforeRankingDeadline, cycleDateProblems, cycleSettingProblems, cycleStage,
} from './bachelorRules.js';
import { eligibleCounts, eligibleStudents, nextBachelorTerm } from './bachelorEligibilityService.js';
import { cairoDateTime, notifyUsers } from './bachelorNotifications.js';

const S = E.BACHELOR_CYCLE_STAGES;

export const TOPIC_TYPE_LABELS = Object.freeze({ research: 'Research', development: 'Development', industry: 'Industry' });
export const TOPIC_LOCATION_LABELS = Object.freeze({ guc_cairo: 'GUC Cairo', guc_berlin: 'GUC Berlin', company: 'Company' });

export function assertId(value, label) {
  if (!mongoose.isValidObjectId(value) || String(new mongoose.Types.ObjectId(value)) !== String(value)) {
    throw httpError(400, `Invalid ${label}.`);
  }
}

/** What the Coordinator may do with the cycle now (the UI shows only these actions). */
export function cyclePermissions(stage) {
  return {
    canEdit: stage !== S.RELEASED,
    canEditRankCount: [S.DRAFT, S.UPCOMING].includes(stage),
    canPublish: stage === S.DRAFT,
    canDelete: stage === S.DRAFT,
    canAddTopics: stage !== S.RELEASED,
    topicsLocked: !beforeRankingDeadline(stage), // title, supervisor, majors, type, location fixed (B2)
    canPreview: ![S.DRAFT, S.RELEASED].includes(stage), // B7: the assignment as it would run now
    canRelease: stage === S.CLOSED, // B7 "Release now": after the ranking deadline (pending proposals still block it)
    hasResults: stage === S.RELEASED,
  };
}

const snapshotName = (p) => (p?.fullName ? { fullName: p.fullName, email: p.email } : null);

export function serializeCycle(cycle, { now = new Date(), counts = null } = {}) {
  const stage = cycleStage(cycle, now);
  return {
    id: cycle._id,
    term: { id: cycle.term?._id ?? cycle.term, name: cycle.termName, termStart: cycle.term?.termStart ?? null },
    opensAt: cycle.opensAt,
    proposalDeadline: cycle.proposalDeadline,
    rankingDeadline: cycle.rankingDeadline,
    releaseAt: cycle.releaseAt,
    rankCount: cycle.rankCount,
    maxStudentsPerSupervisor: cycle.maxStudentsPerSupervisor ?? null,
    stage,
    stageLabel: CYCLE_STAGE_LABELS[stage],
    publishedAt: cycle.publishedAt,
    publishedBy: snapshotName(cycle.publishedBy),
    releasedAt: cycle.release?.releasedAt ?? null,
    createdBy: snapshotName(cycle.createdBy),
    updatedBy: snapshotName(cycle.updatedBy),
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
    permissions: cyclePermissions(stage),
    ...(counts ? { counts } : {}),
  };
}

/** Topics per status and the open seats, for every cycle in `ids`. */
async function topicCounts(ids) {
  const rows = await BachelorTopic.aggregate([
    { $match: { cycle: { $in: ids } } },
    {
      $group: {
        _id: { cycle: '$cycle', status: '$status' },
        count: { $sum: 1 },
        seats: { $sum: '$capacity' },
      },
    },
  ]);
  const byCycle = new Map(ids.map((id) => [String(id), { draft: 0, open: 0, withdrawn: 0, total: 0, openSeats: 0 }]));
  rows.forEach(({ _id, count, seats }) => {
    const entry = byCycle.get(String(_id.cycle));
    entry[_id.status] = count;
    entry.total += count;
    if (_id.status === E.BACHELOR_TOPIC_STATUS.OPEN) entry.openSeats += seats;
  });
  return byCycle;
}

const loadCycle = async (cycleId) => {
  assertId(cycleId, 'cycle ID');
  const cycle = await BachelorCycle.findById(cycleId).populate('term', 'name termStart termEnd season academicYear');
  if (!cycle) throw httpError(404, 'Bachelor cycle not found.');
  return cycle;
};
export { loadCycle };

/** GET /api/bachelor/cycles: every cycle, newest bachelor term first, with its topic counts. */
export async function listCycles() {
  const cycles = await BachelorCycle.find().populate('term', 'termStart').sort({ releaseAt: -1 }).lean();
  const counts = await topicCounts(cycles.map((c) => c._id));
  const now = new Date();
  return cycles.map((c) => serializeCycle(c, { now, counts: { topics: counts.get(String(c._id)) } }));
}

/** GET /api/bachelor/cycles/:id: one cycle with its topic, student and ranking counts. */
export async function getCycle(cycleId) {
  const cycle = await loadCycle(cycleId);
  const [topics, students, rankings, proposalRows] = await Promise.all([
    topicCounts([cycle._id]),
    eligibleCounts(cycle),
    BachelorRanking.countDocuments({ cycle: cycle._id, 'topics.0': { $exists: true } }),
    BachelorProposal.aggregate([{ $match: { cycle: cycle._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const proposals = Object.fromEntries([...E.values(E.BACHELOR_PROPOSAL_STATUS).map((s) => [s, 0]), ...proposalRows.map((r) => [r._id, r.n])]);
  return serializeCycle(cycle, { counts: { topics: topics.get(String(cycle._id)), students, rankings, proposals } });
}

function readDate(value, field, problems) {
  if (value === undefined) return undefined;
  const date = typeof value === 'string' && value.trim() ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    problems.push({ field, message: 'Enter a valid date and time' });
    return null;
  }
  return date;
}

function readWholeNumber(value, field, { nullable = false } = {}, problems) {
  if (value === undefined) return undefined;
  if (nullable && (value === null || value === '')) return null;
  const n = typeof value === 'number' ? value : (/^\d+$/.test(String(value).trim()) ? Number(value) : NaN);
  if (!Number.isInteger(n)) {
    problems.push({ field, message: 'Enter a whole number' });
    return null;
  }
  return n;
}

const invalid = (problems, what) => httpError(400, `${what}: ${problems.map((p) => p.message).join('; ')}`, problems);

/** Reads the editable cycle fields that are present in the body. */
function readCycleBody(body = {}) {
  const problems = [];
  const out = {};
  CYCLE_DATE_FIELDS.forEach((field) => {
    const value = readDate(body[field], field, problems);
    if (value !== undefined) out[field] = value;
  });
  const rankCount = readWholeNumber(body.rankCount, 'rankCount', {}, problems);
  if (rankCount !== undefined) out.rankCount = rankCount;
  const maxLoad = readWholeNumber(body.maxStudentsPerSupervisor, 'maxStudentsPerSupervisor', { nullable: true }, problems);
  if (maxLoad !== undefined) out.maxStudentsPerSupervisor = maxLoad;
  return { values: out, problems };
}

function checkCycle(values, { termStart, now, releaseChanged }) {
  const problems = [...cycleDateProblems(values, { termStart }), ...cycleSettingProblems(values)];
  if (releaseChanged && values.releaseAt instanceof Date && values.releaseAt <= now) {
    problems.push({ field: 'releaseAt', message: 'The release date must be in the future (use Release now to release early)' });
  }
  return problems;
}

/** POST /api/bachelor/cycles (Coordinator). Body: { termId, opensAt, proposalDeadline, rankingDeadline, releaseAt, rankCount?, maxStudentsPerSupervisor? }. */
export async function createCycle(user, body = {}) {
  const next = await nextBachelorTerm();
  if (!next) throw httpError(409, 'There is no upcoming Winter or Spring term to plan bachelor topics for. Ask the Administrator to create it first.');
  if (body.termId !== undefined && String(body.termId) !== String(next._id)) {
    throw httpError(400, `Bachelor topics are chosen for the next term only (${next.name}).`);
  }
  if (await BachelorCycle.exists({ term: next._id })) throw httpError(409, `${next.name} already has a bachelor cycle.`);

  const { values, problems } = readCycleBody(body);
  if (problems.length) throw invalid(problems, 'The cycle could not be created');
  const full = { rankCount: E.BACHELOR_LIMITS.RANK_COUNT, maxStudentsPerSupervisor: null, ...values };
  const now = new Date();
  problems.push(...checkCycle(full, { termStart: next.termStart, now, releaseChanged: true }));
  if (problems.length) throw invalid(problems, 'The cycle could not be created');

  const by = personSnapshot(user);
  try {
    const cycle = await BachelorCycle.create({ ...full, term: next._id, termName: next.name, createdBy: by, updatedBy: by });
    return getCycle(String(cycle._id));
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, `${next.name} already has a bachelor cycle.`);
    throw error;
  }
}

/** PATCH /api/bachelor/cycles/:id (Coordinator). Only the fields sent change. */
export async function updateCycle(user, cycleId, body = {}) {
  const cycle = await loadCycle(cycleId);
  const now = new Date();
  const stage = cycleStage(cycle, now);
  const permissions = cyclePermissions(stage);
  if (!permissions.canEdit) throw httpError(409, 'This cycle has been released and can no longer be changed.');
  if (body.termId !== undefined && String(body.termId) !== String(cycle.term._id)) {
    throw httpError(400, 'The term of a cycle can\'t be changed. Delete the draft cycle and create a new one instead.');
  }

  const { values, problems } = readCycleBody(body);
  if (problems.length) throw invalid(problems, 'The cycle could not be saved'); // unreadable values: no follow-up errors
  if ('rankCount' in values && values.rankCount !== cycle.rankCount && !permissions.canEditRankCount) {
    problems.push({ field: 'rankCount', message: 'The number of topics to rank can\'t change once the cycle has opened' });
  }
  const changed = Object.keys(values).filter((f) => String(values[f]) !== String(cycle[f] ?? null));
  if (!changed.length && !problems.length) return getCycle(cycleId);

  const merged = {
    ...Object.fromEntries([...CYCLE_DATE_FIELDS, 'rankCount', 'maxStudentsPerSupervisor'].map((f) => [f, cycle[f]])),
    ...values,
  };
  problems.push(...checkCycle(merged, { termStart: cycle.term.termStart, now, releaseChanged: changed.includes('releaseAt') }));
  if (problems.length) throw invalid(problems, 'The cycle could not be saved');

  changed.forEach((f) => cycle.set(f, values[f]));
  cycle.updatedBy = personSnapshot(user);
  cycle.increment(); // two people saving at once: the second gets a VersionError (409), not a silent overwrite
  try {
    await cycle.save();
  } catch (error) {
    if (error?.name === 'VersionError') throw httpError(409, 'Someone else changed this cycle at the same time. Reload it and try again.');
    throw error;
  }
  // B8: students who take part hear about moved dates of a published cycle.
  const movedDates = changed.filter((f) => CYCLE_DATE_FIELDS.includes(f));
  if (movedDates.length && cycle.publishedAt) {
    const { normal, advising } = await eligibleStudents(cycle, { select: '_id' });
    const NAMES = { opensAt: 'Opens', proposalDeadline: 'Proposal deadline', rankingDeadline: 'Ranking deadline', releaseAt: 'Release date' };
    await notifyUsers([...normal, ...advising].map((s) => s._id), {
      type: E.NOTIFICATION_TYPES.BACHELOR_CYCLE_DATES_CHANGED,
      title: `${cycle.termName} bachelor dates changed`,
      message: `New dates: ${movedDates.map((f) => `${NAMES[f]} ${cairoDateTime(cycle[f])}`).join('; ')}.`,
      link: '/student/bachelor',
      entity: { kind: 'BachelorCycle', id: cycle._id },
    });
  }
  return getCycle(cycleId);
}

/** POST /api/bachelor/cycles/:id/publish (Coordinator): students see it from opensAt on. */
export async function publishCycle(user, cycleId) {
  const cycle = await loadCycle(cycleId);
  const now = new Date();
  if (cycleStage(cycle, now) !== S.DRAFT) throw httpError(409, 'This cycle is already published.');
  const problems = checkCycle(cycle, { termStart: cycle.term.termStart, now, releaseChanged: true });
  if (problems.length) throw invalid(problems, 'The cycle can\'t be published yet');
  const updated = await BachelorCycle.findOneAndUpdate(
    { _id: cycle._id, publishedAt: null },
    { $set: { publishedAt: now, publishedBy: personSnapshot(user), updatedBy: personSnapshot(user) } },
  );
  if (!updated) throw httpError(409, 'This cycle is already published.');
  return getCycle(cycleId);
}

/** DELETE /api/bachelor/cycles/:id (Coordinator): only a draft (never published) cycle, with its topics. */
export async function deleteCycle(cycleId) {
  const cycle = await loadCycle(cycleId);
  if (cycleStage(cycle) !== S.DRAFT) throw httpError(409, 'A published cycle can\'t be deleted. Students may already be using it.');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const removed = await BachelorCycle.deleteOne({ _id: cycle._id, publishedAt: null }, { session });
      if (removed.deletedCount !== 1) throw httpError(409, 'This cycle was published in the meantime and can\'t be deleted.');
      await BachelorTopic.deleteMany({ cycle: cycle._id }, { session });
    });
  } finally {
    await session.endSession();
  }
  return { deleted: true, termName: cycle.termName };
}

/**
 * GET /api/bachelor/options: everything the cycle and topic forms need in one call: the term a new cycle is for,
 * active doctors (supervisors) and TAs (co-supervisors), catalogue courses, and the field choices and limits.
 */
export async function bachelorOptions() {
  const [next, instructors, courses] = await Promise.all([
    nextBachelorTerm(),
    Instructor.find({ isActive: true }).select('fullName email kind department').sort({ fullName: 1 }).lean(),
    Course.find({ isArchived: { $ne: true } }).select('code name').sort({ code: 1 }).lean(),
  ]);
  const person = (i) => ({ id: i._id, fullName: i.fullName, email: i.email, department: i.department || null });
  return {
    nextTerm: next ? {
      id: next._id, name: next.name, termStart: next.termStart, hasCycle: Boolean(await BachelorCycle.exists({ term: next._id })),
    } : null,
    doctors: instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.DOCTOR).map(person),
    tas: instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.TA).map(person),
    courses: courses.map((c) => ({ id: c._id, code: c.code, name: c.name })),
    majors: E.BACHELOR_MAJORS,
    types: Object.entries(TOPIC_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    locations: Object.entries(TOPIC_LOCATION_LABELS).map(([value, label]) => ({ value, label })),
    limits: E.BACHELOR_LIMITS,
  };
}

