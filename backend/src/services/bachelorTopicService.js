/**
 * Sprint 3 B2 (Bachleor.md): the topic catalogue of a cycle, managed by the Coordinator and the Admin.
 * What may change follows the cycle's stage (bachelorRules.topicPermissions):
 *   before the ranking deadline  everything; withdraw takes the topic out of every ranking
 *   ranking deadline -> release  add topics, raise capacity, edit text only (rankings are frozen)
 *   after release                text edits; capacity not below the assigned students; withdraw if nobody is assigned
 * Notifications to students who ranked a changed topic come with B8.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  BachelorAssignment, BachelorRanking, BachelorTopic, Course, Instructor, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import {
  TOPIC_FIELDS, beforeRankingDeadline, cleanTopicValues, cycleStage, topicChangeProblems, topicFieldProblems, topicPermissions,
} from './bachelorRules.js';
import {
  TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS, assertId, loadCycle, serializeCycle,
} from './bachelorCycleService.js';
import { escapeRegex } from './studentDirectory.js';
import { exportFileName, topicsWorkbook } from './bachelorExport.js';
import { notifyRankers, notifyUsers } from './bachelorNotifications.js';

// B8: changes a student ranked by, worth telling them about.
const NOTIFY_FIELDS = Object.freeze({ title: 'title', supervisor: 'supervisor', capacity: 'number of seats', type: 'type', location: 'location' });

const T = E.BACHELOR_TOPIC_STATUS;

const person = (p) => (p ? { id: p._id, fullName: p.fullName, email: p.email, isActive: p.isActive !== false } : null);

/** Demand per topic: how many current rankings hold it first, and anywhere. */
export async function demandFor(cycleId) {
  const rows = await BachelorRanking.aggregate([
    { $match: { cycle: new mongoose.Types.ObjectId(String(cycleId)) } },
    { $unwind: { path: '$topics', includeArrayIndex: 'position' } },
    { $group: { _id: '$topics', anywhere: { $sum: 1 }, firstChoice: { $sum: { $cond: [{ $eq: ['$position', 0] }, 1, 0] } } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { firstChoice: r.firstChoice, anywhere: r.anywhere }]));
}

export function serializeTopic(topic, { stage, demand = { firstChoice: 0, anywhere: 0 }, reservedFor = null } = {}) {
  const supervisor = topic.supervisor?._id ? topic.supervisor : null;
  const supervisorInactive = supervisor ? supervisor.isActive === false : false;
  return {
    id: topic._id,
    cycleId: topic.cycle,
    title: topic.title,
    description: topic.description,
    majors: topic.majors,
    supervisor: person(supervisor),
    coSupervisor: person(topic.coSupervisor?._id ? topic.coSupervisor : null),
    capacity: topic.capacity,
    assignedCount: topic.assignedCount || 0,
    type: topic.type,
    typeLabel: TOPIC_TYPE_LABELS[topic.type] || topic.type,
    location: topic.location,
    locationLabel: TOPIC_LOCATION_LABELS[topic.location] || topic.location,
    partner: topic.partner || '',
    skills: topic.skills || [],
    recommendedCourses: (topic.recommendedCourses || []).filter((c) => c?._id).map((c) => ({ id: c._id, code: c.code, name: c.name })),
    status: topic.status,
    source: topic.source,
    reservedFor,
    proposalId: topic.proposal || null,
    demand,
    flags: { inactiveSupervisor: supervisorInactive },
    permissions: stage ? topicPermissions({
      stage, topic, ranked: demand.anywhere, assignedCount: topic.assignedCount || 0, supervisorInactive,
    }) : null,
    withdrawal: topic.withdrawal?.at ? { at: topic.withdrawal.at, by: topic.withdrawal.by?.fullName || null, note: topic.withdrawal.note || null } : null,
    createdBy: topic.createdBy?.fullName || null,
    updatedBy: topic.updatedBy?.fullName || null,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
  };
}

export const POPULATE = [
  { path: 'supervisor', select: 'fullName email isActive kind' },
  { path: 'coSupervisor', select: 'fullName email isActive kind' },
  { path: 'recommendedCourses', select: 'code name' },
];

async function reservedForMap(topics) {
  const ids = topics.map((t) => t.reservedFor).filter(Boolean);
  if (!ids.length) return new Map();
  const students = await Student.find({ _id: { $in: ids } }).select('fullName studentId').lean();
  return new Map(students.map((s) => [String(s._id), { id: s._id, fullName: s.fullName, studentId: s.studentId }]));
}

function readListQuery(query = {}) {
  const text = (key) => (typeof query[key] === 'string' && query[key].trim() ? query[key].trim() : undefined);
  const one = (key, allowed) => {
    const value = text(key);
    if (value && !allowed.includes(value)) throw httpError(400, `${key} must be one of: ${allowed.join(', ')}.`);
    return value;
  };
  const search = text('search');
  if (search && search.length > 100) throw httpError(400, 'Search must be 100 characters or fewer.');
  const supervisor = text('supervisor');
  if (supervisor) assertId(supervisor, 'supervisor ID');
  return {
    search,
    supervisor,
    status: one('status', E.values(T)),
    major: one('major', E.BACHELOR_MAJORS),
    type: one('type', E.values(E.BACHELOR_TOPIC_TYPES)),
    location: one('location', E.values(E.BACHELOR_TOPIC_LOCATIONS)),
    source: one('source', E.values(E.BACHELOR_TOPIC_SOURCES)),
    sort: one('sort', ['title', 'demand', 'newest']) || 'title',
  };
}

/** GET /api/bachelor/cycles/:id/topics (Coordinator, Admin): every topic of the cycle, filtered and sorted. */
export async function listTopics(cycleId, query = {}) {
  const cycle = await loadCycle(cycleId);
  const input = readListQuery(query);
  const filter = { cycle: cycle._id };
  ['status', 'type', 'location', 'source'].forEach((key) => { if (input[key]) filter[key] = input[key]; });
  if (input.major) filter.majors = input.major;
  if (input.supervisor) filter.supervisor = new mongoose.Types.ObjectId(input.supervisor);
  if (input.search) {
    const words = input.search.split(/\s+/).map(escapeRegex).join('\\s+');
    const contains = { $regex: words, $options: 'i' };
    const supervisors = await Instructor.find({ fullName: contains }).select('_id').lean();
    filter.$or = [
      { title: contains }, { description: contains }, { skills: contains }, { partner: contains },
      { supervisor: { $in: supervisors.map((s) => s._id) } },
    ];
  }
  const now = new Date();
  const stage = cycleStage(cycle, now);
  const [topics, demand] = await Promise.all([
    BachelorTopic.find(filter).populate(POPULATE).collation({ locale: 'en', strength: 2 }).sort({ title: 1 }).lean(),
    demandFor(cycle._id),
  ]);
  const reserved = await reservedForMap(topics);
  let rows = topics.map((t) => serializeTopic(t, {
    stage, demand: demand.get(String(t._id)), reservedFor: reserved.get(String(t.reservedFor)) || null,
  }));
  if (input.sort === 'demand') rows = rows.sort((a, b) => b.demand.firstChoice - a.demand.firstChoice || b.demand.anywhere - a.demand.anywhere);
  if (input.sort === 'newest') rows = rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return { cycle: serializeCycle(cycle, { now }), topics: rows, total: rows.length };
}

async function loadTopic(topicId) {
  assertId(topicId, 'topic ID');
  const topic = await BachelorTopic.findById(topicId);
  if (!topic) throw httpError(404, 'Bachelor topic not found.');
  const cycle = await loadCycle(String(topic.cycle));
  return { topic, cycle };
}

async function topicView(topicId) {
  const topic = await BachelorTopic.findById(topicId).populate(POPULATE).lean();
  if (!topic) throw httpError(404, 'Bachelor topic not found.');
  const cycle = await loadCycle(String(topic.cycle));
  const now = new Date();
  const stage = cycleStage(cycle, now);
  const [demand, reserved] = await Promise.all([demandFor(cycle._id), reservedForMap([topic])]);
  return {
    ...serializeTopic(topic, { stage, demand: demand.get(String(topic._id)), reservedFor: reserved.get(String(topic.reservedFor)) || null }),
    cycle: serializeCycle(cycle, { now }),
  };
}

/** GET /api/bachelor/topics/:id (Coordinator, Admin). */
export async function getTopic(topicId) {
  assertId(topicId, 'topic ID');
  return topicView(topicId);
}

/** Reads the topic fields present in the body: { title, description, majors, supervisorId, coSupervisorId, capacity, ... }. */
function readTopicBody(body = {}) {
  const out = {};
  const problems = [];
  const idField = (key, field, { nullable }) => {
    if (!(key in body)) return;
    const value = body[key];
    if (nullable && (value === null || value === '')) { out[field] = null; return; }
    if (!mongoose.isValidObjectId(value)) { problems.push({ field, message: 'Choose someone from the list' }); return; }
    out[field] = String(value);
  };
  ['title', 'description', 'type', 'location', 'partner'].forEach((f) => { if (f in body) out[f] = typeof body[f] === 'string' ? body[f] : ''; });
  if ('majors' in body) out.majors = Array.isArray(body.majors) ? body.majors.map(String) : [];
  if ('skills' in body) out.skills = Array.isArray(body.skills) || typeof body.skills === 'string' ? body.skills : [];
  if ('capacity' in body) {
    const n = typeof body.capacity === 'number' ? body.capacity : (/^\d+$/.test(String(body.capacity).trim()) ? Number(body.capacity) : NaN);
    out.capacity = n;
  }
  idField('supervisorId', 'supervisor', { nullable: false });
  idField('coSupervisorId', 'coSupervisor', { nullable: true });
  if ('recommendedCourseIds' in body) {
    const ids = Array.isArray(body.recommendedCourseIds) ? [...new Set(body.recommendedCourseIds.map(String))] : [];
    if (ids.some((id) => !mongoose.isValidObjectId(id))) problems.push({ field: 'recommendedCourses', message: 'Choose courses from the list' });
    else out.recommendedCourses = ids;
  }
  if ('status' in body) {
    if (![T.DRAFT, T.OPEN].includes(body.status)) problems.push({ field: 'status', message: 'Status must be draft or open' });
    else out.status = body.status;
  }
  return { values: cleanTopicValues(out), problems };
}

/** The supervisor must be an active doctor and the co-supervisor an active TA; recommended courses must exist. */
export async function referenceProblems(values, current = null) {
  const problems = [];
  const checkInstructor = async (field, kind, label) => {
    if (!values[field]) return;
    if (current && String(current[field] ?? '') === values[field]) return; // unchanged: keep even if now inactive
    const doc = await Instructor.findById(values[field]).select('kind isActive fullName').lean();
    if (!doc || doc.kind !== kind) problems.push({ field, message: `Choose a ${label} from the list` });
    else if (!doc.isActive) problems.push({ field, message: `${doc.fullName} is no longer active` });
  };
  await checkInstructor('supervisor', E.INSTRUCTOR_KINDS.DOCTOR, 'doctor');
  await checkInstructor('coSupervisor', E.INSTRUCTOR_KINDS.TA, 'teaching assistant');
  if (values.recommendedCourses?.length) {
    const known = new Set((current?.recommendedCourses || []).map(String));
    const added = values.recommendedCourses.filter((id) => !known.has(id));
    if (added.length) {
      const found = await Course.countDocuments({ _id: { $in: added }, isArchived: { $ne: true } });
      if (found !== added.length) problems.push({ field: 'recommendedCourses', message: 'Some recommended courses are not in the catalogue' });
    }
  }
  return problems;
}

const invalid = (problems, what) => httpError(400, `${what}: ${problems.map((p) => p.message).join('; ')}`, problems);
const duplicateTitle = (title) => httpError(409, `A topic called "${title}" already exists in this cycle.`, [{ field: 'title', message: 'This title is already used in this cycle' }]);

/** POST /api/bachelor/cycles/:id/topics (Coordinator, Admin). New topics start as draft unless status: 'open'. */
export async function createTopic(user, cycleId, body = {}) {
  const cycle = await loadCycle(cycleId);
  const stage = cycleStage(cycle);
  if (stage === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'Topics can\'t be added to a released cycle.');

  const { values, problems } = readTopicBody(body);
  const topic = {
    capacity: 1, location: E.BACHELOR_TOPIC_LOCATIONS.CAIRO, partner: '', skills: [], recommendedCourses: [], coSupervisor: null, status: T.DRAFT, ...values,
  };
  problems.push(...topicFieldProblems(topic, TOPIC_FIELDS), ...await referenceProblems(topic));
  if (problems.length) throw invalid(problems, 'The topic could not be saved');

  const by = personSnapshot(user);
  try {
    const created = await BachelorTopic.create({
      ...topic,
      cycle: cycle._id,
      source: E.BACHELOR_TOPIC_SOURCES.CATALOG,
      publishedAt: topic.status === T.OPEN ? new Date() : null,
      createdBy: by,
      updatedBy: by,
    });
    return topicView(created._id);
  } catch (error) {
    if (error?.code === 11000) throw duplicateTitle(topic.title);
    throw error;
  }
}

/** Students who ranked the topic but whose major the topic no longer accepts: it leaves their ranking (B2). */
async function pullFromOtherMajors(topic, majors, session) {
  const rankings = await BachelorRanking.find({ cycle: topic.cycle, topics: topic._id }).select('student').session(session).lean();
  if (!rankings.length) return [];
  const students = await Student.find({ _id: { $in: rankings.map((r) => r.student) }, major: { $nin: majors } }).select('_id').session(session).lean();
  if (!students.length) return [];
  await BachelorRanking.updateMany(
    { cycle: topic.cycle, student: { $in: students.map((s) => s._id) } },
    { $pull: { topics: topic._id } },
    { session },
  );
  return students.map((s) => s._id);
}

async function permissionsFor(topic, cycle) {
  const stage = cycleStage(cycle);
  const [ranked, supervisor] = await Promise.all([
    BachelorRanking.countDocuments({ cycle: cycle._id, topics: topic._id }),
    Instructor.findById(topic.supervisor).select('isActive').lean(),
  ]);
  const assignedCount = topic.assignedCount || 0;
  return {
    stage,
    assignedCount,
    permissions: topicPermissions({ stage, topic, ranked, assignedCount, supervisorInactive: supervisor ? !supervisor.isActive : true }),
  };
}

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** PATCH /api/bachelor/topics/:id (Coordinator, Admin). Only the fields sent change. */
export async function updateTopic(user, topicId, body = {}) {
  const { topic, cycle } = await loadTopic(topicId);
  const { values, problems } = readTopicBody(body);
  if (problems.length) throw invalid(problems, 'The topic could not be saved');

  const current = {
    ...topic.toObject(),
    supervisor: String(topic.supervisor),
    coSupervisor: topic.coSupervisor ? String(topic.coSupervisor) : null,
    recommendedCourses: topic.recommendedCourses.map(String),
  };
  const changes = Object.fromEntries(Object.entries(values).filter(([field, value]) => !sameValue(value, current[field])));
  if (!Object.keys(changes).length) return topicView(topic._id);

  const { permissions, assignedCount, stage } = await permissionsFor(topic, cycle);
  const notAllowed = topicChangeProblems(permissions, topic, changes, { assignedCount });
  if (notAllowed.length) throw httpError(409, `This change is not allowed now: ${notAllowed.map((p) => p.message).join('; ')}`, notAllowed);

  const merged = { ...current, ...changes };
  const fieldProblems = [
    ...topicFieldProblems(merged, Object.keys(changes).filter((f) => TOPIC_FIELDS.includes(f))),
    ...await referenceProblems(changes, current),
  ];
  if (fieldProblems.length) throw invalid(fieldProblems, 'The topic could not be saved');

  Object.entries(changes).forEach(([field, value]) => topic.set(field, value));
  if (changes.status === T.OPEN && !topic.publishedAt) topic.publishedAt = new Date();
  topic.updatedBy = personSnapshot(user);
  topic.increment();

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await topic.save({ session });
      const removed = changes.majors && beforeRankingDeadline(stage) ? await pullFromOtherMajors(topic, changes.majors, session) : [];
      // B8: students who lost the topic, and those who still rank it but should see what changed.
      await notifyRankers(removed, topic, `"${topic.title}" is no longer open to your major, so it was removed from your ranking and the topics below it moved up.`, session);
      const changed = Object.keys(changes).filter((f) => NOTIFY_FIELDS[f]).map((f) => NOTIFY_FIELDS[f]);
      if (changed.length && stage !== E.BACHELOR_CYCLE_STAGES.RELEASED) {
        const holders = await BachelorRanking.find({ cycle: topic.cycle, topics: topic._id }).select('student').session(session).lean();
        await notifyRankers(holders.map((r) => r.student), topic, `The ${changed.join(', ')} of "${topic.title}", which is in your ranking, changed. Check it is still the topic you want.`, session);
      } else if (changed.length) {
        // After release rankings are history: tell the students who got the topic instead.
        const holders = await BachelorAssignment.find({ cycle: topic.cycle, topic: topic._id }).select('student').session(session).lean();
        await notifyUsers(holders.map((a) => a.student), {
          type: E.NOTIFICATION_TYPES.BACHELOR_TOPIC_CHANGED,
          title: `Your bachelor topic changed: ${topic.title}`,
          message: `The ${changed.join(', ')} of your bachelor topic "${topic.title}" changed.`,
          link: '/student/bachelor/my-topic',
          entity: { kind: 'BachelorTopic', id: topic._id },
        }, session);
      }
    });
  } catch (error) {
    if (error?.code === 11000) throw duplicateTitle(topic.title);
    if (error?.name === 'VersionError') throw httpError(409, 'Someone else changed this topic at the same time. Reload it and try again.');
    throw error;
  } finally {
    await session.endSession();
  }
  return topicView(topic._id);
}

/** POST /api/bachelor/topics/:id/withdraw (Coordinator, Admin). Body: { note? }. Removes it from every ranking. */
export async function withdrawTopic(user, topicId, body = {}) {
  const { topic, cycle } = await loadTopic(topicId);
  const { permissions, stage } = await permissionsFor(topic, cycle);
  if (!permissions.canWithdraw) {
    if (topic.status === T.WITHDRAWN) throw httpError(409, 'This topic is already withdrawn.');
    if (topic.source === E.BACHELOR_TOPIC_SOURCES.PROPOSAL) throw httpError(409, 'A student\'s accepted proposal can\'t be withdrawn. Revoke the proposal instead.');
    if (stage === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'Students are assigned to this topic, so it can\'t be withdrawn. Reassign them first.');
    throw httpError(409, 'Topics can\'t be withdrawn between the ranking deadline and the release: rankings are frozen.');
  }
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > E.BACHELOR_LIMITS.NOTE_MAX) throw httpError(400, `The note must be ${E.BACHELOR_LIMITS.NOTE_MAX} characters or fewer.`);

  let removedFrom = 0;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const updated = await BachelorTopic.findOneAndUpdate(
        { _id: topic._id, status: { $ne: T.WITHDRAWN }, assignedCount: 0 },
        { $set: { status: T.WITHDRAWN, withdrawal: { at: new Date(), by: personSnapshot(user), note }, updatedBy: personSnapshot(user) }, $inc: { __v: 1 } },
        { session },
      );
      if (!updated) throw httpError(409, 'This topic changed in the meantime. Reload it and try again.');
      // After release rankings are history (and nobody holds this topic): nothing else changes.
      if (stage === E.BACHELOR_CYCLE_STAGES.RELEASED) return;
      // B2: it leaves every ranking; the topics below it move up one place, and those students are told (B8).
      const holders = await BachelorRanking.find({ cycle: topic.cycle, topics: topic._id }).select('student').session(session).lean();
      await notifyRankers(holders.map((r) => r.student), topic, `"${topic.title}" was withdrawn and removed from your ranking; the topics below it moved up.${note ? ` Reason: ${note}` : ''}`, session);
      const result = await BachelorRanking.updateMany({ cycle: topic.cycle, topics: topic._id }, { $pull: { topics: topic._id } }, { session });
      removedFrom = result.modifiedCount;
    });
  } finally {
    await session.endSession();
  }
  return { topic: await topicView(topic._id), removedFromRankings: removedFrom };
}

/** POST /api/bachelor/topics/:id/restore (Coordinator, Admin): a withdrawn topic comes back as a draft (before the ranking deadline). */
export async function restoreTopic(user, topicId) {
  const { topic, cycle } = await loadTopic(topicId);
  const { permissions } = await permissionsFor(topic, cycle);
  if (!permissions.canRestore) {
    throw httpError(409, topic.status !== T.WITHDRAWN ? 'Only a withdrawn topic can be restored.' : 'Withdrawn topics can only be restored before the ranking deadline.');
  }
  const updated = await BachelorTopic.findOneAndUpdate(
    { _id: topic._id, status: T.WITHDRAWN },
    { $set: { status: T.DRAFT, updatedBy: personSnapshot(user) }, $unset: { withdrawal: '' }, $inc: { __v: 1 } },
  );
  if (!updated) throw httpError(409, 'This topic changed in the meantime. Reload it and try again.');
  return topicView(topic._id);
}

/** DELETE /api/bachelor/topics/:id (Coordinator, Admin): only a draft nobody ranked or was assigned. */
export async function deleteTopic(topicId) {
  const { topic, cycle } = await loadTopic(topicId);
  const { permissions } = await permissionsFor(topic, cycle);
  if (!permissions.canDelete) {
    throw httpError(409, topic.status === T.DRAFT
      ? 'This topic is used in rankings or assignments, so it can\'t be deleted.'
      : 'Only draft topics can be deleted. Withdraw an open topic instead.');
  }
  if (await BachelorAssignment.exists({ topic: topic._id })) throw httpError(409, 'Students are assigned to this topic, so it can\'t be deleted.');
  const removed = await BachelorTopic.deleteOne({ _id: topic._id, status: T.DRAFT });
  if (removed.deletedCount !== 1) throw httpError(409, 'This topic changed in the meantime. Reload it and try again.');
  return { deleted: true, title: topic.title, cycleId: topic.cycle };
}

/** GET /api/bachelor/cycles/:id/topics/export (Coordinator, Admin): the cycle's topics with the list's filters, as .xlsx (B4). */
export async function exportTopics(cycleId, query = {}) {
  const { cycle, topics } = await listTopics(cycleId, query);
  return { buffer: await topicsWorkbook(topics, { staff: true }), fileName: exportFileName(cycle.term.name) };
}
