/**
 * Sprint 3 B7 (Bachleor.md): preview, release, results and manual changes.
 *   Preview  the assignment as it would run now, nothing saved (Coordinator).
 *   Release  automatic once releaseAt passes (startBachelorJobs), or "Release now" after the ranking deadline.
 *            Runs the pure assignTopics() and stores the result in ONE transaction, behind a conditional claim on
 *            the cycle, so it can never run twice. Pending proposals block it (the job tells the Coordinators once).
 *   Results  every assignment with filters, live "no longer eligible" flags, and students who became eligible
 *            after the release (they have no topic yet); .xlsx export.
 *   Manual   the Coordinator assigns, moves or unassigns a student after release (reason required). Seats change
 *            with conditional updates inside a transaction.
 * Notifications (B8) are in-app only.
 */
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import * as E from '../constants/index.js';
import {
  BachelorAssignment, BachelorCycle, BachelorProposal, BachelorRanking, BachelorTopic, Notification, Staff, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { cycleStage, releaseProblem } from './bachelorRules.js';
import { assignTopics, assignmentStats, matchText } from './bachelorAssignment.js';
import { TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS, assertId, loadCycle } from './bachelorCycleService.js';
import { eligibleStudents, studentEligibility } from './bachelorEligibilityService.js';
import { currentCycleForStudents, studentCycleView } from './bachelorStudentService.js';
import { cairoDateTime, notifyCoordinators, notifyUsers } from './bachelorNotifications.js';
import { exportFileName } from './bachelorExport.js';

const M = E.BACHELOR_MATCH_TYPES;
const N = E.NOTIFICATION_TYPES;
const STUDENT_SELECT = 'studentId fullName email major currentSemester studentType gpa completedCreditHours assignedAdvisor accountStatus enrollmentStatus bachelorProjectRegistration';

export const MATCH_LABELS = Object.freeze({
  proposal: 'Own proposal', ranked: 'Ranked', no_preference: 'No preference', manual: 'Manual',
});

const pendingProposals = (cycleId, session = null) => BachelorProposal.countDocuments({ cycle: cycleId, status: E.BACHELOR_PROPOSAL_STATUS.PENDING }).session(session);

/** Everything assignTopics() needs, read in one transaction when `session` is given. */
async function loadInput(cycle, session = null) {
  const { normal, advising } = await eligibleStudents(cycle, { select: STUDENT_SELECT, session });
  const people = [...normal, ...advising];
  const topics = await BachelorTopic.find({ cycle: cycle._id, status: E.BACHELOR_TOPIC_STATUS.OPEN })
    .populate('supervisor', 'fullName').session(session).lean();
  const rankings = await BachelorRanking.find({ cycle: cycle._id }).session(session).lean();
  const proposals = await BachelorProposal.find({ cycle: cycle._id, status: E.BACHELOR_PROPOSAL_STATUS.ACCEPTED }).select('student topic').session(session).lean();
  const firstChoice = new Map();
  rankings.forEach((r) => { if (r.topics[0]) firstChoice.set(String(r.topics[0]), (firstChoice.get(String(r.topics[0])) || 0) + 1); });
  return {
    people,
    topicDocs: topics,
    input: {
      students: people.map((s) => ({ id: String(s._id), studentId: s.studentId, major: s.major, gpa: s.gpa ?? null, passedHours: s.completedCreditHours ?? 0 })),
      topics: topics.map((t) => ({
        id: String(t._id), title: t.title, majors: t.majors, capacity: t.capacity, supervisor: String(t.supervisor?._id ?? t.supervisor),
        source: t.source, reservedFor: t.reservedFor ? String(t.reservedFor) : null, firstChoiceCount: firstChoice.get(String(t._id)) || 0,
      })),
      rankings: new Map(rankings.map((r) => [String(r.student), r.topics.map(String)])),
      proposals: proposals.map((p) => ({ student: String(p.student), topic: String(p.topic) })),
      maxStudentsPerSupervisor: cycle.maxStudentsPerSupervisor ?? null,
    },
  };
}

function resultRows(assignments, people, topicDocs) {
  const personById = new Map(people.map((s) => [String(s._id), s]));
  const topicById = new Map(topicDocs.map((t) => [String(t._id), t]));
  return assignments.map((a) => {
    const s = personById.get(String(a.student)) || {};
    const t = a.topic ? topicById.get(String(a.topic)) : null;
    return {
      student: { id: a.student, studentId: s.studentId, fullName: s.fullName, major: s.major, studentType: s.studentType },
      topic: t ? { id: t._id, title: t.title, supervisor: t.supervisor?.fullName || null } : null,
      matchType: a.matchType,
      matchLabel: a.topic ? MATCH_LABELS[a.matchType] : 'Unassigned',
      rankReceived: a.rankReceived,
      gpaUsed: a.gpaUsed,
    };
  });
}

function fillOf(topicDocs, stats) {
  const topics = topicDocs.map((t) => ({
    id: t._id, title: t.title, supervisor: t.supervisor?.fullName || null, capacity: t.capacity, assigned: stats.byTopic[String(t._id)] || 0, source: t.source,
  })).sort((a, b) => a.title.localeCompare(b.title));
  const supervisors = new Map();
  topics.forEach((t) => { if (t.assigned) supervisors.set(t.supervisor, (supervisors.get(t.supervisor) || 0) + t.assigned); });
  return { topics, supervisors: [...supervisors].map(([fullName, students]) => ({ fullName, students })).sort((a, b) => b.students - a.students || a.fullName.localeCompare(b.fullName)) };
}

/** GET /api/bachelor/cycles/:id/preview (Coordinator): the assignment if it ran now. Nothing is saved. */
export async function previewCycle(cycleId) {
  const cycle = await loadCycle(cycleId);
  const stage = cycleStage(cycle);
  if (stage === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'This cycle has been released. Open its results instead.');
  const [{ people, topicDocs, input }, pending] = await Promise.all([loadInput(cycle), pendingProposals(cycle._id)]);
  const { assignments, stats } = assignTopics(input);
  return {
    stats,
    rows: resultRows(assignments, people, topicDocs).sort((a, b) => String(a.student.studentId).localeCompare(String(b.student.studentId))),
    ...fillOf(topicDocs, stats),
    pendingProposals: pending,
    releaseProblem: releaseProblem({ cycle, stage, pendingProposals: pending }),
    stage,
    termName: cycle.termName,
    releaseAt: cycle.releaseAt,
  };
}

/** One notification per key: the job may see the same situation many times. */
async function notifyOnce(recipientIds, content, keyPrefix) {
  await Promise.all([...new Set(recipientIds.map(String))].map((recipient) => Notification.updateOne(
    { dedupeKey: `${keyPrefix}:${recipient}` },
    { $setOnInsert: { ...content, recipient, dedupeKey: `${keyPrefix}:${recipient}`, email: { requested: false, status: 'skipped' } } },
    { upsert: true },
  ).catch((error) => { if (error?.code !== 11000) throw error; })));
}

/**
 * Runs and stores the assignment. `by` = the Coordinator ("Release now") or null (the job). Throws 409 when it
 * can't run (already released, before the ranking deadline, pending proposals). Returns the stats.
 */
export async function releaseCycle(cycleId, by = null, now = new Date()) {
  assertId(cycleId, 'cycle ID');
  const auto = !by;
  const before = await BachelorCycle.findById(cycleId);
  if (!before) throw httpError(404, 'Bachelor cycle not found.');
  const problem = releaseProblem({ cycle: before, stage: cycleStage(before, now), pendingProposals: await pendingProposals(before._id), auto, now });
  if (problem) throw httpError(409, problem);

  const session = await mongoose.startSession();
  let stats;
  try {
    await session.withTransaction(async () => {
      // The claim: only one run can move the cycle out of "not released" (a second one conflicts or finds it taken).
      const cycle = await BachelorCycle.findOneAndUpdate(
        { _id: before._id, 'release.releasedAt': null, publishedAt: { $ne: null } },
        { $set: { 'release.startedAt': now, 'release.releasedAt': now, ...(by ? { 'release.by': personSnapshot(by) } : {}), ...(auto ? {} : { releaseAt: now }) } },
        { session, returnDocument: 'after' },
      );
      if (!cycle) throw httpError(409, 'This cycle has already been released.');
      if (await pendingProposals(cycle._id, session)) throw httpError(409, 'A topic proposal is still waiting for a decision.');

      const { people, topicDocs, input } = await loadInput(cycle, session);
      const result = assignTopics(input);
      stats = result.stats;
      const personById = new Map(people.map((s) => [String(s._id), s]));
      await BachelorAssignment.insertMany(result.assignments.map((a) => ({
        cycle: cycle._id,
        student: a.student,
        studentSnapshot: personSnapshot({ ...personById.get(String(a.student)), role: E.ROLES.STUDENT }),
        topic: a.topic,
        matchType: a.matchType,
        rankReceived: a.rankReceived,
        gpaUsed: a.gpaUsed,
        passedHoursUsed: a.passedHoursUsed,
        rankingSnapshot: a.rankingSnapshot,
        history: [{ action: a.topic ? 'assigned' : 'unassigned', to: a.topic, by: by ? personSnapshot(by) : undefined, at: now, reason: 'Release' }],
      })), { session });
      for (const t of topicDocs) {
        // eslint-disable-next-line no-await-in-loop
        await BachelorTopic.updateOne({ _id: t._id }, { $set: { assignedCount: result.stats.byTopic[String(t._id)] || 0 } }, { session });
      }

      // B8: students, the Advisors of advising students, and a summary for the Coordinators.
      const topicById = new Map(topicDocs.map((t) => [String(t._id), t]));
      const link = '/student/bachelor/my-topic';
      for (const a of result.assignments) {
        const s = personById.get(String(a.student));
        const t = a.topic ? topicById.get(String(a.topic)) : null;
        const content = t ? {
          type: N.BACHELOR_TOPIC_ASSIGNED,
          title: 'Your bachelor topic is out',
          message: `Your bachelor topic is "${t.title}" with ${t.supervisor?.fullName || 'your supervisor'}. ${matchText(a)}`,
          link,
          entity: { kind: 'BachelorCycle', id: cycle._id },
        } : {
          type: N.BACHELOR_NOT_ASSIGNED,
          title: 'No bachelor topic yet',
          message: 'No topic with a free seat was left for your major. The Coordinator will assign you a topic.',
          link,
          entity: { kind: 'BachelorCycle', id: cycle._id },
        };
        // eslint-disable-next-line no-await-in-loop
        await notifyUsers([a.student], content, session);
        if (s?.studentType === E.STUDENT_TYPES.ADVISING && s.assignedAdvisor && t) {
          // eslint-disable-next-line no-await-in-loop
          await notifyUsers([s.assignedAdvisor], {
            type: N.BACHELOR_TOPIC_ASSIGNED,
            title: `Bachelor topic for ${s.fullName}`,
            message: `${s.fullName} (${s.studentId}) got "${t.title}" with ${t.supervisor?.fullName || 'their supervisor'}.`,
            link: `/students/${s._id}/bachelor-project`,
            entity: { kind: 'BachelorCycle', id: cycle._id },
          }, session);
        }
      }
      await notifyCoordinators({
        type: N.BACHELOR_ASSIGNMENT_SUMMARY,
        title: `${cycle.termName} bachelor topics released`,
        message: `${stats.assigned} of ${stats.students} students got a topic: ${stats.firstChoice} their first choice, ${stats.topThree} a top-3 choice, ${stats.proposal} their own proposal, ${stats.noPreference} without a preference.`
          + (stats.unassigned ? ` ${stats.unassigned} ${stats.unassigned === 1 ? 'student has' : 'students have'} no topic yet: assign them on the results page.` : ''),
        link: `/bachelor/cycles/${cycle._id}/results`,
        entity: { kind: 'BachelorCycle', id: cycle._id },
      }, session);
    });
  } finally {
    await session.endSession();
  }
  return stats;
}

const HOUR = 60 * 60 * 1000;
export const REMINDER_HOURS = 48;

/**
 * B8: "topics are open" once per student (students who become eligible later get it too), and, in the last 48 hours
 * before the ranking deadline, one reminder per deadline to students whose ranking is missing or incomplete (not
 * those with an accepted proposal).
 */
export async function sendOpenAndReminderNotifications(now = new Date()) {
  const cycles = await BachelorCycle.find({ publishedAt: { $ne: null }, 'release.releasedAt': null, opensAt: { $lte: now }, rankingDeadline: { $gt: now } }).lean();
  for (const cycle of cycles) {
    // eslint-disable-next-line no-await-in-loop
    const { normal, advising } = await eligibleStudents(cycle, { select: '_id major' });
    const students = [...normal, ...advising];
    const proposalsOpen = now <= new Date(cycle.proposalDeadline);
    // eslint-disable-next-line no-await-in-loop
    await notifyOnce(students.map((s) => s._id), {
      type: N.BACHELOR_CYCLE_OPENED,
      title: `${cycle.termName} bachelor topics are open`,
      message: `Browse the topics of your major${proposalsOpen ? `, propose your own idea by ${cairoDateTime(cycle.proposalDeadline)},` : ''} and rank up to ${cycle.rankCount} topics by ${cairoDateTime(cycle.rankingDeadline)}.`,
      link: '/student/bachelor',
      entity: { kind: 'BachelorCycle', id: cycle._id },
    }, `bachelor-cycle-opened:${cycle._id}`);

    if (new Date(cycle.rankingDeadline).getTime() - now.getTime() > REMINDER_HOURS * HOUR) continue;
    // eslint-disable-next-line no-await-in-loop
    const [rankings, accepted, topics] = await Promise.all([
      BachelorRanking.find({ cycle: cycle._id }).select('student topics').lean(),
      BachelorProposal.find({ cycle: cycle._id, status: E.BACHELOR_PROPOSAL_STATUS.ACCEPTED }).distinct('student'),
      BachelorTopic.find({ cycle: cycle._id, status: E.BACHELOR_TOPIC_STATUS.OPEN, source: E.BACHELOR_TOPIC_SOURCES.CATALOG }).select('majors').lean(),
    ]);
    const ranked = new Map(rankings.map((r) => [String(r.student), r.topics.length]));
    const reserved = new Set(accepted.map(String));
    const required = (major) => Math.min(cycle.rankCount, topics.filter((t) => t.majors.includes(major)).length);
    const behind = students.filter((s) => !reserved.has(String(s._id)) && (ranked.get(String(s._id)) || 0) < required(s.major));
    // eslint-disable-next-line no-await-in-loop
    await notifyOnce(behind.map((s) => s._id), {
      type: N.BACHELOR_RANKING_REMINDER,
      title: 'Your bachelor ranking is not complete',
      message: `Rankings close on ${cairoDateTime(cycle.rankingDeadline)}. Rank up to ${cycle.rankCount} topics in order; an incomplete ranking is still used, but a complete one gives you the best chance of a topic you want.`,
      link: '/student/bachelor/ranking',
      entity: { kind: 'BachelorCycle', id: cycle._id },
    }, `bachelor-ranking-reminder:${cycle._id}:${new Date(cycle.rankingDeadline).toISOString()}`);
  }
}

/**
 * The background job (every minute): "topics are open" and ranking reminders (B8), releases due cycles (or tells the
 * Coordinators once why it waits) and flags released students who are no longer eligible (B7, B9).
 */
export async function runBachelorJobs(now = new Date()) {
  await sendOpenAndReminderNotifications(now);
  const due = await BachelorCycle.find({ publishedAt: { $ne: null }, 'release.releasedAt': null, releaseAt: { $lte: now } }).lean();
  for (const cycle of due) {
    // eslint-disable-next-line no-await-in-loop
    const pending = await pendingProposals(cycle._id);
    if (pending) {
      const coordinators = await Staff.find({ role: E.ROLES.COORDINATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).select('_id').lean();
      // eslint-disable-next-line no-await-in-loop
      await notifyOnce(coordinators.map((c) => c._id), {
        type: N.BACHELOR_RELEASE_DELAYED,
        title: `${cycle.termName} bachelor release is waiting`,
        message: `The release date has passed, but ${pending} topic ${pending === 1 ? 'proposal is' : 'proposals are'} still waiting for a decision. Topics are released as soon as ${pending === 1 ? 'it is' : 'they are'} decided.`,
        link: `/bachelor/cycles/${cycle._id}/proposals`,
        entity: { kind: 'BachelorCycle', id: cycle._id },
      }, `bachelor-release-delayed:${cycle._id}:${new Date(cycle.releaseAt).toISOString()}`);
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      await releaseCycle(String(cycle._id), null, now);
      console.log(`Bachelor topics released for ${cycle.termName}`);
    } catch (error) {
      if (error.status !== 409) console.error(`Bachelor release for ${cycle.termName} failed: ${error.message}`);
    }
  }

  // Released and still running: a student assigned a topic who no longer takes part (e.g. the Advisor removed the project).
  const released = await BachelorCycle.find({ 'release.releasedAt': { $ne: null } }).populate('term', 'termEnd').lean();
  for (const cycle of released.filter((c) => c.term && new Date(c.term.termEnd) > now)) {
    // eslint-disable-next-line no-await-in-loop
    const { normal, advising } = await eligibleStudents(cycle, { select: '_id' });
    const eligible = new Set([...normal, ...advising].map((s) => String(s._id)));
    // eslint-disable-next-line no-await-in-loop
    const lost = (await BachelorAssignment.find({ cycle: cycle._id, topic: { $ne: null } }).lean()).filter((a) => !eligible.has(String(a.student)));
    if (!lost.length) continue;
    const coordinators = await Staff.find({ role: E.ROLES.COORDINATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).select('_id').lean();
    for (const a of lost) {
      // eslint-disable-next-line no-await-in-loop
      await notifyOnce(coordinators.map((c) => c._id), {
        type: N.BACHELOR_ELIGIBILITY_LOST,
        title: 'A student with a bachelor topic no longer takes part',
        message: `${a.studentSnapshot?.fullName} (${a.studentSnapshot?.studentId}) has a ${cycle.termName} bachelor topic but no longer takes part in the cycle. Unassign them on the results page if that is right.`,
        link: `/bachelor/cycles/${cycle._id}/results?flag=ineligible`,
        entity: { kind: 'BachelorAssignment', id: a._id },
      }, `bachelor-eligibility-lost:${a._id}`);
    }
  }
}

/** Starts the release job (server.js). Returns a stop function. */
export function startBachelorJobs(intervalMs = 60_000) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runBachelorJobs(); } catch (error) { console.error(`Bachelor job failed: ${error.message}`); } finally { running = false; }
  };
  void tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

/* ------------------------------------------------------------------ */
/* Results and manual changes                                          */
/* ------------------------------------------------------------------ */

function assertReleased(cycle) {
  if (cycleStage(cycle) !== E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'This cycle has not been released yet. Use the preview instead.');
}

async function resultsData(cycle) {
  const [assignments, { normal, advising }, topics] = await Promise.all([
    BachelorAssignment.find({ cycle: cycle._id }).lean(),
    eligibleStudents(cycle, { select: STUDENT_SELECT }),
    BachelorTopic.find({ cycle: cycle._id }).populate('supervisor', 'fullName').lean(),
  ]);
  const eligible = new Map([...normal, ...advising].map((s) => [String(s._id), s]));
  const topicById = new Map(topics.map((t) => [String(t._id), t]));
  const students = await Student.find({ _id: { $in: assignments.map((a) => a.student) } }).select(STUDENT_SELECT).lean();
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const rows = assignments.map((a) => {
    const s = studentById.get(String(a.student)) || {};
    const t = a.topic ? topicById.get(String(a.topic)) : null;
    return {
      id: a._id,
      student: { id: a.student, studentId: a.studentSnapshot?.studentId || s.studentId, fullName: a.studentSnapshot?.fullName || s.fullName, major: s.major, studentType: s.studentType },
      topic: t ? { id: t._id, title: t.title, supervisor: t.supervisor?.fullName || null, supervisorId: t.supervisor?._id || null } : null,
      matchType: a.matchType,
      matchLabel: a.topic ? MATCH_LABELS[a.matchType] : 'Unassigned',
      rankReceived: a.rankReceived,
      gpaUsed: a.gpaUsed,
      noLongerEligible: !eligible.has(String(a.student)),
      history: (a.history || []).map((h) => ({ ...h, from: h.from ? topicById.get(String(h.from))?.title || null : null, to: h.to ? topicById.get(String(h.to))?.title || null : null, by: h.by?.fullName || null })),
    };
  });
  // B9: students who became eligible after the release have no assignment yet.
  const assignedIds = new Set(assignments.map((a) => String(a.student)));
  const newcomers = [...eligible.values()].filter((s) => !assignedIds.has(String(s._id))).map((s) => ({
    id: null,
    student: { id: s._id, studentId: s.studentId, fullName: s.fullName, major: s.major, studentType: s.studentType },
    topic: null,
    matchType: null,
    matchLabel: 'Eligible, no topic',
    rankReceived: null,
    gpaUsed: s.gpa ?? null,
    noLongerEligible: false,
    eligibleAfterRelease: true,
    history: [],
  }));
  return { rows: [...rows, ...newcomers], topics, assignments };
}

/** GET /api/bachelor/cycles/:id/results?search=&major=&match=&supervisor=&flag= (Coordinator). */
export async function listResults(cycleId, query = {}) {
  const cycle = await loadCycle(cycleId);
  assertReleased(cycle);
  const { rows, topics, assignments } = await resultsData(cycle);
  const q = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
  const filtered = rows.filter((r) => (!query.major || r.student.major === query.major)
    && (!query.match || (query.match === 'unassigned' ? !r.topic : r.topic && r.matchType === query.match))
    && (!query.supervisor || String(r.topic?.supervisorId) === String(query.supervisor))
    && (!query.flag || (query.flag === 'ineligible' ? r.noLongerEligible : query.flag === 'new' ? r.eligibleAfterRelease : true))
    && (!q || [r.student.fullName, r.student.studentId, r.topic?.title].some((x) => x && x.toLowerCase().includes(q))))
    .sort((a, b) => Number(Boolean(a.topic)) - Number(Boolean(b.topic)) || String(a.student.studentId).localeCompare(String(b.student.studentId)));
  const stats = assignmentStats(assignments, topics.map((t) => ({ id: String(t._id), supervisor: String(t.supervisor?._id) })));
  return {
    termName: cycle.termName,
    releasedAt: cycle.release?.releasedAt,
    stats: { ...stats, noLongerEligible: rows.filter((r) => r.noLongerEligible).length, eligibleAfterRelease: rows.filter((r) => r.eligibleAfterRelease).length },
    rows: filtered,
    supervisorOptions: [...new Map(topics.filter((t) => t.supervisor).map((t) => [String(t.supervisor._id), t.supervisor.fullName])).entries()]
      .map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    // For the "Change" dialog: open topics with their free seats.
    topicOptions: topics.filter((t) => t.status === E.BACHELOR_TOPIC_STATUS.OPEN).map((t) => ({
      id: t._id, title: t.title, majors: t.majors, supervisor: t.supervisor?.fullName || null, free: t.capacity - (t.assignedCount || 0),
      reservedFor: t.reservedFor || null,
    })).sort((a, b) => a.title.localeCompare(b.title)),
  };
}

/** GET /api/bachelor/cycles/:id/results/export (Coordinator): the results as .xlsx. */
export async function exportResults(cycleId) {
  const { rows, termName } = await listResults(cycleId);
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Results', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: 'Student ID', width: 12 }, { header: 'Name', width: 26 }, { header: 'Major', width: 8 }, { header: 'GPA used', width: 10 },
    { header: 'Topic', width: 46 }, { header: 'Supervisor', width: 26 }, { header: 'Match', width: 16 }, { header: 'Rank received', width: 14 },
    { header: 'No longer eligible', width: 18 },
  ];
  rows.forEach((r) => sheet.addRow([r.student.studentId, r.student.fullName, r.student.major, r.gpaUsed ?? '', r.topic?.title || '', r.topic?.supervisor || '',
    r.matchLabel, r.rankReceived ?? '', r.noLongerEligible ? 'Yes' : '']));
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 9 } };
  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), fileName: exportFileName(termName).replace('topics', 'results') };
}

/**
 * PUT /api/bachelor/cycles/:id/assignments/:studentId (Coordinator). Body: { topicId | null, reason }.
 * Assign / move (topicId) or unassign (null). The target must be open, in the student's major, not reserved for
 * someone else, have a free seat and a supervisor under the limit. Seats change atomically.
 */
export async function changeAssignment(user, cycleId, studentId, body = {}) {
  assertId(studentId, 'student ID');
  const cycle = await loadCycle(cycleId);
  assertReleased(cycle);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw httpError(400, 'A reason is required.', [{ field: 'reason', message: 'Explain the change to the student' }]);
  if (reason.length > E.BACHELOR_LIMITS.NOTE_MAX) throw httpError(400, `The reason must be ${E.BACHELOR_LIMITS.NOTE_MAX} characters or fewer.`);
  const topicId = body.topicId == null || body.topicId === '' ? null : String(body.topicId);
  if (topicId) assertId(topicId, 'topic ID');

  const student = await Student.findById(studentId).select(STUDENT_SELECT).lean();
  if (!student) throw httpError(404, 'Student not found.');
  const existing = await BachelorAssignment.findOne({ cycle: cycle._id, student: student._id }).lean();
  if (topicId) {
    const eligibility = await studentEligibility(student, cycle);
    if (!eligibility.eligible) throw httpError(409, `${student.fullName} no longer takes part in this cycle, so they can only be unassigned.`);
  }
  if (!topicId && !existing?.topic) throw httpError(409, `${student.fullName} has no topic to remove.`);
  if (topicId && String(existing?.topic) === topicId) throw httpError(409, `${student.fullName} already has this topic.`);

  const by = personSnapshot(user);
  const now = new Date();
  const session = await mongoose.startSession();
  let target = null;
  try {
    await session.withTransaction(async () => {
      if (topicId) {
        target = await BachelorTopic.findById(topicId).populate('supervisor', 'fullName').session(session).lean();
        if (!target || String(target.cycle) !== String(cycle._id)) throw httpError(404, 'Topic not found in this cycle.');
        if (target.status !== E.BACHELOR_TOPIC_STATUS.OPEN) throw httpError(409, `"${target.title}" is not open.`);
        if (!target.majors.includes(student.major)) throw httpError(409, `"${target.title}" is not open to ${student.major} students.`);
        if (target.reservedFor && String(target.reservedFor) !== String(student._id)) throw httpError(409, `"${target.title}" is another student's reserved proposal.`);
        if (cycle.maxStudentsPerSupervisor != null) {
          const [load] = await BachelorTopic.aggregate([
            { $match: { cycle: cycle._id, supervisor: target.supervisor._id } },
            { $group: { _id: null, n: { $sum: '$assignedCount' } } },
          ]).session(session);
          if ((load?.n || 0) >= cycle.maxStudentsPerSupervisor) throw httpError(409, `${target.supervisor.fullName} already has ${cycle.maxStudentsPerSupervisor} students, the limit for this cycle.`);
        }
        // Conditional seat: only while assignedCount < capacity.
        const seat = await BachelorTopic.updateOne(
          { _id: target._id, $expr: { $lt: ['$assignedCount', '$capacity'] } },
          { $inc: { assignedCount: 1 } },
          { session },
        );
        if (seat.modifiedCount !== 1) throw httpError(409, `"${target.title}" has no free seat. Raise its capacity first.`);
      }
      if (existing?.topic) {
        await BachelorTopic.updateOne({ _id: existing.topic, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session });
      }
      const action = !topicId ? 'unassigned' : existing?.topic ? 'reassigned' : 'assigned';
      await BachelorAssignment.updateOne(
        { cycle: cycle._id, student: student._id },
        {
          $set: { topic: topicId, matchType: M.MANUAL, rankReceived: null },
          $setOnInsert: { studentSnapshot: personSnapshot({ ...student, role: E.ROLES.STUDENT }), gpaUsed: student.gpa ?? null, passedHoursUsed: student.completedCreditHours ?? null, rankingSnapshot: [] },
          $push: { history: { action, from: existing?.topic ?? null, to: topicId, by, at: now, reason } },
        },
        { session, upsert: true },
      );
      const message = topicId
        ? `Your bachelor topic is now "${target.title}" with ${target.supervisor?.fullName || 'your supervisor'}. Reason: ${reason}`
        : `Your bachelor topic was removed. Reason: ${reason}`;
      await notifyUsers([student._id], {
        type: N.BACHELOR_ASSIGNMENT_CHANGED, title: 'Your bachelor topic changed', message, link: '/student/bachelor/my-topic', entity: { kind: 'BachelorCycle', id: cycle._id },
      }, session);
      if (student.studentType === E.STUDENT_TYPES.ADVISING && student.assignedAdvisor) {
        await notifyUsers([student.assignedAdvisor], {
          type: N.BACHELOR_ASSIGNMENT_CHANGED,
          title: `Bachelor topic changed for ${student.fullName}`,
          message: `${student.fullName} (${student.studentId}): ${topicId ? `now "${target.title}"` : 'topic removed'}. Reason: ${reason}`,
          link: `/students/${student._id}/bachelor-project`,
          entity: { kind: 'BachelorCycle', id: cycle._id },
        }, session);
      }
    });
  } finally {
    await session.endSession();
  }
  return listResults(cycleId);
}

/* ------------------------------------------------------------------ */
/* What students and Advisors see                                      */
/* ------------------------------------------------------------------ */

const contact = (p) => (p?._id ? { fullName: p.fullName, email: p.email } : null);

/** GET /api/bachelor/student/assignment: before release the date (or "delayed"); after it, the topic. */
export async function myAssignment(student) {
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) throw httpError(404, 'No bachelor topics have been published yet.');
  const eligibility = await studentEligibility(student, cycle);
  const view = studentCycleView(cycle, now);
  const released = view.stage === E.BACHELOR_CYCLE_STAGES.RELEASED;
  const base = { cycle: view, eligibility, released, delayed: !released && new Date(cycle.releaseAt) <= now };
  if (!released) return { ...base, assignment: null };
  const assignment = await BachelorAssignment.findOne({ cycle: cycle._id, student: student._id })
    .populate({ path: 'topic', populate: [{ path: 'supervisor', select: 'fullName email' }, { path: 'coSupervisor', select: 'fullName email' }] }).lean();
  if (!assignment) return { ...base, assignment: null };
  const t = assignment.topic;
  return {
    ...base,
    assignment: {
      matchType: assignment.matchType,
      matchText: matchText({ ...assignment, topic: t?._id }),
      rankReceived: assignment.rankReceived,
      topic: t ? {
        id: t._id, title: t.title, description: t.description, supervisor: contact(t.supervisor), coSupervisor: contact(t.coSupervisor),
        typeLabel: TOPIC_TYPE_LABELS[t.type], locationLabel: TOPIC_LOCATION_LABELS[t.location], partner: t.partner || '', skills: t.skills || [],
      } : null,
    },
  };
}

/**
 * GET /api/bachelor/students/:id (Advisor in the advising system for advising students; Coordinator for anyone):
 * the student's ranking and proposal before release, then their topic (decision 13). Read-only.
 */
export async function studentBachelorOverview(user, studentId) {
  assertId(studentId, 'student ID');
  const student = await Student.findById(studentId).select(STUDENT_SELECT).lean();
  if (!student) throw httpError(404, 'Student not found.');
  if (user.role === E.ROLES.ADVISOR) {
    if (!user.advising?.isMember) throw httpError(403, 'Only Advisors in the advising system can see this.');
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) throw httpError(403, 'Advisors see bachelor topics of advising students only.');
  }
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) return { cycle: null };
  const view = studentCycleView(cycle, now);
  const [eligibility, ranking, proposal, assignment] = await Promise.all([
    studentEligibility(student, cycle),
    BachelorRanking.findOne({ cycle: cycle._id, student: student._id }).populate('topics', 'title').lean(),
    BachelorProposal.findOne({ cycle: cycle._id, student: student._id }).sort({ createdAt: -1 }).populate('supervisor', 'fullName').lean(),
    view.stage === E.BACHELOR_CYCLE_STAGES.RELEASED
      ? BachelorAssignment.findOne({ cycle: cycle._id, student: student._id }).populate({ path: 'topic', populate: { path: 'supervisor', select: 'fullName email' } }).lean()
      : null,
  ]);
  return {
    cycle: view,
    eligibility,
    ranking: (ranking?.topics || []).map((t) => t.title),
    rankCount: cycle.rankCount,
    proposal: proposal ? { title: proposal.title, status: proposal.status, supervisor: proposal.supervisor?.fullName || null, note: proposal.decision?.note || null } : null,
    assignment: assignment ? {
      topic: assignment.topic ? { title: assignment.topic.title, supervisor: contact(assignment.topic.supervisor) } : null,
      matchText: matchText({ ...assignment, topic: assignment.topic?._id }, { third: true }),
    } : null,
  };
}

