/**
 * Sprint 3 B1, B4 (Bachleor.md): the student side of bachelor topics. A student sees the current cycle and their
 * eligibility; an eligible student browses the open topics of their major (from the opening date), opens one,
 * and exports what they see to Excel. Everything is scoped by req.user, never by a caller-supplied id.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { BachelorCycle, BachelorRanking, BachelorTopic, CourseAttempt, Instructor } from '../models/index.js';
import httpError from '../utils/httpError.js';
import {
  CYCLE_STAGE_LABELS, courseStanding, cycleStage, studentCanSeeTopic, studentTopicsVisible,
} from './bachelorRules.js';
import { studentEligibility } from './bachelorEligibilityService.js';
import { TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS, assertId } from './bachelorCycleService.js';
import { POPULATE, demandFor } from './bachelorTopicService.js';
import { exportFileName, topicsWorkbook } from './bachelorExport.js';
import { escapeRegex } from './studentDirectory.js';

/** The cycle students work in: the published cycle of the earliest term that has not ended yet. */
export async function currentCycleForStudents(now = new Date()) {
  const cycles = await BachelorCycle.find({ publishedAt: { $ne: null } }).populate('term', 'name termStart termEnd').lean();
  return cycles
    .filter((c) => c.term && new Date(c.term.termEnd) > now)
    .sort((a, b) => new Date(a.term.termStart) - new Date(b.term.termStart))[0] || null;
}

export function studentCycleView(cycle, now) {
  const stage = cycleStage(cycle, now);
  return {
    id: cycle._id,
    term: { name: cycle.term.name, termStart: cycle.term.termStart },
    opensAt: cycle.opensAt,
    proposalDeadline: cycle.proposalDeadline,
    rankingDeadline: cycle.rankingDeadline,
    releaseAt: cycle.releaseAt,
    releasedAt: cycle.release?.releasedAt ?? null,
    rankCount: cycle.rankCount,
    stage,
    stageLabel: CYCLE_STAGE_LABELS[stage],
  };
}

/** The student's topic filter: open, their major, catalogue topics or their own accepted proposal (B4). */
const visibleFilter = (cycleId, student) => ({
  cycle: cycleId,
  status: E.BACHELOR_TOPIC_STATUS.OPEN,
  majors: student.major,
  $or: [{ source: E.BACHELOR_TOPIC_SOURCES.CATALOG }, { reservedFor: student._id }],
});

/** GET /api/bachelor/student/cycle: the cycle, the student's eligibility and whether topics can be browsed. */
export async function studentCycle(student) {
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) return { cycle: null, eligibility: null, topicsVisible: false, topicCount: 0 };
  const eligibility = await studentEligibility(student, cycle);
  const view = studentCycleView(cycle, now);
  const topicsVisible = eligibility.eligible && studentTopicsVisible(view.stage);
  const topicCount = topicsVisible ? await BachelorTopic.countDocuments(visibleFilter(cycle._id, student)) : 0;
  return { cycle: view, eligibility, topicsVisible, topicCount };
}

/** Loads the cycle and refuses with a reason the student understands when they can't browse topics. */
export async function assertCanBrowse(student) {
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) throw httpError(404, 'No bachelor topics have been published yet.');
  const eligibility = await studentEligibility(student, cycle);
  if (!eligibility.eligible) throw httpError(403, eligibility.reason);
  const view = studentCycleView(cycle, now);
  if (!studentTopicsVisible(view.stage)) {
    throw httpError(403, `Bachelor topics open on ${new Date(cycle.opensAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' })}.`);
  }
  return { cycle, view };
}

function studentTopicView(topic, { demand, myRank, standings }) {
  const person = (p) => (p?._id ? { id: p._id, fullName: p.fullName, email: p.email } : null);
  return {
    id: topic._id,
    title: topic.title,
    description: topic.description,
    majors: topic.majors,
    supervisor: person(topic.supervisor),
    coSupervisor: person(topic.coSupervisor),
    type: topic.type,
    typeLabel: TOPIC_TYPE_LABELS[topic.type] || topic.type,
    location: topic.location,
    locationLabel: TOPIC_LOCATION_LABELS[topic.location] || topic.location,
    partner: topic.partner || '',
    capacity: topic.capacity,
    skills: topic.skills || [],
    recommendedCourses: (topic.recommendedCourses || []).filter((c) => c?._id).map((c) => ({
      id: c._id, code: c.code, name: c.name, standing: standings.get(String(c._id)) || courseStanding([]),
    })),
    demand: demand || { firstChoice: 0, anywhere: 0 },
    myRank,
    reservedForMe: topic.source === E.BACHELOR_TOPIC_SOURCES.PROPOSAL,
  };
}

/** Demand, the student's own ranking and their results in the topics' recommended courses. */
async function topicContext(cycleId, student, topics) {
  const courseIds = [...new Set(topics.flatMap((t) => (t.recommendedCourses || []).map((c) => String(c._id ?? c))))];
  const [demand, ranking, attempts] = await Promise.all([
    demandFor(cycleId),
    BachelorRanking.findOne({ cycle: cycleId, student: student._id }).select('topics').lean(),
    courseIds.length ? CourseAttempt.find({ student: student._id, course: { $in: courseIds } }).select('course result grade academicYear season attemptType').lean() : [],
  ]);
  const byCourse = new Map();
  attempts.forEach((a) => byCourse.set(String(a.course), [...(byCourse.get(String(a.course)) || []), a]));
  const standings = new Map([...byCourse].map(([id, list]) => [id, courseStanding(list)]));
  const rankOf = new Map((ranking?.topics || []).map((id, i) => [String(id), i + 1]));
  return { demand, rankOf, standings };
}

function readQuery(query = {}) {
  const text = (key) => (typeof query[key] === 'string' && query[key].trim() ? query[key].trim() : undefined);
  const search = text('search');
  if (search && search.length > 100) throw httpError(400, 'Search must be 100 characters or fewer.');
  const type = text('type');
  if (type && !E.values(E.BACHELOR_TOPIC_TYPES).includes(type)) throw httpError(400, 'Unknown topic type.');
  const location = text('location');
  if (location && !E.values(E.BACHELOR_TOPIC_LOCATIONS).includes(location)) throw httpError(400, 'Unknown location.');
  const supervisor = text('supervisor');
  if (supervisor) assertId(supervisor, 'supervisor ID');
  const sort = text('sort') || 'title';
  if (!['title', 'popular', 'least_popular'].includes(sort)) throw httpError(400, 'Sort must be title, popular or least_popular.');
  return { search, type, location, supervisor, sort };
}

async function visibleTopics(cycle, student, query) {
  const input = readQuery(query);
  const filter = visibleFilter(cycle._id, student);
  if (input.type) filter.type = input.type;
  if (input.location) filter.location = input.location;
  if (input.supervisor) filter.supervisor = new mongoose.Types.ObjectId(input.supervisor);
  if (input.search) {
    const contains = { $regex: input.search.split(/\s+/).map(escapeRegex).join('\\s+'), $options: 'i' };
    const supervisors = await Instructor.find({ fullName: contains }).select('_id').lean();
    filter.$and = [{ $or: [{ title: contains }, { description: contains }, { skills: contains }, { partner: contains }, { supervisor: { $in: supervisors.map((s) => s._id) } }] }];
  }
  const topics = await BachelorTopic.find(filter).populate(POPULATE).collation({ locale: 'en', strength: 2 }).sort({ title: 1 }).lean();
  const ctx = await topicContext(cycle._id, student, topics);
  let rows = topics.map((t) => studentTopicView(t, { demand: ctx.demand.get(String(t._id)), myRank: ctx.rankOf.get(String(t._id)) ?? null, standings: ctx.standings }));
  // Popularity = ranked first, then ranked anywhere; ties keep the title order.
  const popularity = (t) => t.demand.firstChoice * 1000 + t.demand.anywhere;
  if (input.sort === 'popular') rows = rows.sort((a, b) => popularity(b) - popularity(a));
  if (input.sort === 'least_popular') rows = rows.sort((a, b) => popularity(a) - popularity(b));
  return rows;
}

/** GET /api/bachelor/student/topics: the topics this student can see, filtered and sorted. */
export async function listStudentTopics(student, query) {
  const { cycle, view } = await assertCanBrowse(student);
  const topics = await visibleTopics(cycle, student, query);
  const supervisors = await BachelorTopic.find(visibleFilter(cycle._id, student)).populate('supervisor', 'fullName').select('supervisor').lean();
  const supervisorOptions = [...new Map(supervisors.filter((t) => t.supervisor).map((t) => [String(t.supervisor._id), t.supervisor.fullName])).entries()]
    .map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  return { cycle: view, topics, total: topics.length, supervisorOptions };
}

/** GET /api/bachelor/student/topics/:id: one visible topic (404 for anything the student can't see). */
export async function getStudentTopic(student, topicId) {
  assertId(topicId, 'topic ID');
  const { cycle, view } = await assertCanBrowse(student);
  const topic = await BachelorTopic.findOne({ _id: topicId, cycle: cycle._id }).populate(POPULATE).lean();
  if (!topic || !studentCanSeeTopic(topic, student)) throw httpError(404, 'This topic is not available to you.');
  const ctx = await topicContext(cycle._id, student, [topic]);
  return {
    cycle: view,
    topic: studentTopicView(topic, { demand: ctx.demand.get(String(topic._id)), myRank: ctx.rankOf.get(String(topic._id)) ?? null, standings: ctx.standings }),
  };
}

/** GET /api/bachelor/student/topics/export: what the student sees with the same filters, as .xlsx. */
export async function exportStudentTopics(student, query) {
  const { cycle } = await assertCanBrowse(student);
  const topics = await visibleTopics(cycle, student, query);
  return { buffer: await topicsWorkbook(topics, { staff: false }), fileName: exportFileName(cycle.term.name) };
}
