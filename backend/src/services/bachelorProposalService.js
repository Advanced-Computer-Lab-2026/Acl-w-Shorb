/**
 * Sprint 3 B5 (Bachleor.md): students propose their own bachelor topic; the Coordinator accepts or rejects it.
 *   Student:     submit / edit / withdraw while the cycle is Open (until the proposal deadline); one active
 *                (pending or accepted) proposal per cycle; a new one after a rejection.
 *   Coordinator: list, read, accept (optionally fixing title / description; creates a topic reserved for the
 *                student), reject (note required), revoke an accepted one before release (note required).
 * Decisions are not blocked by the proposal deadline. Every action is in the proposal's history and the other
 * side gets an in-app notification (B8). Status changes are conditional updates inside a transaction.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  BachelorCycle, BachelorProposal, BachelorTopic, Instructor, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import {
  PROPOSAL_FIELDS, acceptProblem, cleanTopicValues, cycleStage, proposalFieldProblems, proposalsOpen, titleKey,
} from './bachelorRules.js';
import { TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS, assertId, loadCycle } from './bachelorCycleService.js';
import { studentEligibility } from './bachelorEligibilityService.js';
import { currentCycleForStudents, studentCycleView } from './bachelorStudentService.js';
import { referenceProblems } from './bachelorTopicService.js';
import { notifyCoordinators, notifyUsers } from './bachelorNotifications.js';
import { escapeRegex } from './studentDirectory.js';

const P = E.BACHELOR_PROPOSAL_STATUS;
const L = E.BACHELOR_LIMITS;
const ACTIVE = [P.PENDING, P.ACCEPTED];

export const PROPOSAL_STATUS_LABELS = Object.freeze({
  pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', revoked: 'Revoked',
});

const person = (p) => (p?._id ? { id: p._id, fullName: p.fullName, email: p.email, isActive: p.isActive !== false } : null);
const snap = (p) => (p?.fullName ? { fullName: p.fullName, email: p.email } : null);

function serializeProposal(proposal, { staff = false } = {}) {
  return {
    id: proposal._id,
    cycleId: proposal.cycle,
    student: staff ? {
      id: proposal.student, fullName: proposal.studentSnapshot?.fullName, studentId: proposal.studentSnapshot?.studentId, email: proposal.studentSnapshot?.email,
    } : undefined,
    major: proposal.major,
    title: proposal.title,
    description: proposal.description,
    supervisor: person(proposal.supervisor),
    coSupervisor: person(proposal.coSupervisor),
    type: proposal.type,
    typeLabel: TOPIC_TYPE_LABELS[proposal.type] || proposal.type,
    location: proposal.location,
    locationLabel: TOPIC_LOCATION_LABELS[proposal.location] || proposal.location,
    partner: proposal.partner || '',
    skills: proposal.skills || [],
    motivation: proposal.motivation,
    status: proposal.status,
    statusLabel: PROPOSAL_STATUS_LABELS[proposal.status] || proposal.status,
    decision: proposal.decision?.at ? { by: snap(proposal.decision.by), at: proposal.decision.at, note: proposal.decision.note || null } : null,
    topicId: proposal.topic || null,
    history: (proposal.history || []).map((h) => ({ from: h.from || null, to: h.to, at: h.at, by: snap(h.by), note: h.note || null })),
    submittedAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
  };
}

const POPULATE = [
  { path: 'supervisor', select: 'fullName email isActive' },
  { path: 'coSupervisor', select: 'fullName email isActive' },
];

/** Reads the proposal fields present in the body (ids for the supervisor and co-supervisor). */
function readBody(body = {}) {
  const out = {};
  const problems = [];
  ['title', 'description', 'type', 'location', 'partner', 'motivation'].forEach((f) => { if (f in body) out[f] = typeof body[f] === 'string' ? body[f] : ''; });
  if ('skills' in body) out.skills = Array.isArray(body.skills) || typeof body.skills === 'string' ? body.skills : [];
  if ('supervisorId' in body) {
    if (!mongoose.isValidObjectId(body.supervisorId)) problems.push({ field: 'supervisor', message: 'Choose a supervisor from the list' });
    else out.supervisor = String(body.supervisorId);
  }
  if ('coSupervisorId' in body) {
    if (body.coSupervisorId === null || body.coSupervisorId === '') out.coSupervisor = null;
    else if (!mongoose.isValidObjectId(body.coSupervisorId)) problems.push({ field: 'coSupervisor', message: 'Choose a co-supervisor from the list' });
    else out.coSupervisor = String(body.coSupervisorId);
  }
  const values = cleanTopicValues(out);
  if (typeof values.motivation === 'string') values.motivation = values.motivation.trim();
  return { values, problems };
}

const invalid = (problems, what) => httpError(400, `${what}: ${problems.map((p) => p.message).join('; ')}`, problems);

/** A catalogue topic with the same title already exists: the student should rank it instead. */
async function titleTaken(cycleId, title, exceptTopicId = null) {
  return BachelorTopic.exists({ cycle: cycleId, titleKey: titleKey(title), ...(exceptTopicId ? { _id: { $ne: exceptTopicId } } : {}) });
}

/* ------------------------------------------------------------------ */
/* Student                                                              */
/* ------------------------------------------------------------------ */

/** The student's cycle; refuses with a reason when they don't take part. */
async function studentCycleFor(student) {
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) throw httpError(404, 'No bachelor topics have been published yet.');
  const eligibility = await studentEligibility(student, cycle);
  if (!eligibility.eligible) throw httpError(403, eligibility.reason);
  return { cycle, view: studentCycleView(cycle, now) };
}

function assertProposalsOpen(view) {
  if (proposalsOpen(view.stage)) return;
  if (view.stage === E.BACHELOR_CYCLE_STAGES.UPCOMING) throw httpError(403, 'Proposals open when the bachelor topics open.');
  throw httpError(403, 'The proposal deadline has passed.');
}

/** GET /api/bachelor/student/proposals: the student's proposals in the current cycle (newest first) and whether they can submit. */
export async function myProposals(student) {
  const { cycle, view } = await studentCycleFor(student);
  const proposals = await BachelorProposal.find({ cycle: cycle._id, student: student._id }).populate(POPULATE).sort({ createdAt: -1 }).lean();
  const active = proposals.find((p) => ACTIVE.includes(p.status));
  let cannotSubmit = null;
  if (!proposalsOpen(view.stage)) cannotSubmit = view.stage === E.BACHELOR_CYCLE_STAGES.UPCOMING ? 'Proposals open when the bachelor topics open.' : 'The proposal deadline has passed.';
  else if (active) cannotSubmit = active.status === P.PENDING ? 'Your proposal is waiting for the Coordinator. Edit or withdraw it instead.' : 'Your proposal was accepted.';
  return {
    cycle: view,
    proposals: proposals.map((p) => serializeProposal(p)),
    canSubmit: !cannotSubmit,
    cannotSubmit,
    canEdit: proposalsOpen(view.stage),
  };
}

async function studentProposal(student, proposalId) {
  assertId(proposalId, 'proposal ID');
  const proposal = await BachelorProposal.findOne({ _id: proposalId, student: student._id });
  if (!proposal) throw httpError(404, 'Proposal not found.');
  return proposal;
}

/** POST /api/bachelor/student/proposals: submit a proposal (B5). */
export async function submitProposal(student, body = {}) {
  const { cycle, view } = await studentCycleFor(student);
  assertProposalsOpen(view);
  const { values, problems } = readBody(body);
  const proposal = { location: E.BACHELOR_TOPIC_LOCATIONS.CAIRO, partner: '', skills: [], coSupervisor: null, ...values };
  problems.push(...proposalFieldProblems(proposal, PROPOSAL_FIELDS), ...await referenceProblems(proposal));
  if (problems.length) throw invalid(problems, 'Your proposal could not be submitted');
  if (await titleTaken(cycle._id, proposal.title)) {
    throw httpError(409, 'A topic with this title already exists in the catalogue. Rank that topic instead, or give your idea its own title.', [{ field: 'title', message: 'This title is already a topic' }]);
  }
  const by = personSnapshot(student);
  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      [created] = await BachelorProposal.create([{
        ...proposal,
        cycle: cycle._id,
        student: student._id,
        studentSnapshot: by,
        major: student.major,
        status: P.PENDING,
        history: [{ to: P.PENDING, by, note: 'Proposal submitted' }],
      }], { session });
      await notifyCoordinators({
        type: E.NOTIFICATION_TYPES.BACHELOR_PROPOSAL_SUBMITTED,
        title: 'Bachelor topic proposal needs review',
        message: `${student.fullName} (${student.studentId}, ${student.major}) proposed "${created.title}".`,
        link: `/bachelor/proposals/${created._id}`,
        entity: { kind: 'BachelorProposal', id: created._id },
      }, session);
    });
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, 'You already have a pending or accepted proposal in this cycle.');
    throw error;
  } finally {
    await session.endSession();
  }
  return serializeProposal(await BachelorProposal.findById(created._id).populate(POPULATE).lean());
}

/** PATCH /api/bachelor/student/proposals/:id: edit a pending proposal before the deadline. */
export async function editProposal(student, proposalId, body = {}) {
  const proposal = await studentProposal(student, proposalId);
  const { view } = await studentCycleFor(student);
  assertProposalsOpen(view);
  if (proposal.status !== P.PENDING) throw httpError(409, `This proposal is ${PROPOSAL_STATUS_LABELS[proposal.status].toLowerCase()} and can no longer be edited.`);
  const { values, problems } = readBody(body);
  const current = { ...proposal.toObject(), supervisor: String(proposal.supervisor), coSupervisor: proposal.coSupervisor ? String(proposal.coSupervisor) : null };
  const changes = Object.fromEntries(Object.entries(values).filter(([f, v]) => JSON.stringify(v ?? null) !== JSON.stringify(current[f] ?? null)));
  if (!Object.keys(changes).length) return serializeProposal(await BachelorProposal.findById(proposal._id).populate(POPULATE).lean());
  const merged = { ...current, ...changes };
  problems.push(
    ...proposalFieldProblems(merged, [...new Set([...Object.keys(changes), ...(changes.type || changes.location ? ['partner'] : [])])].filter((f) => PROPOSAL_FIELDS.includes(f))),
    ...await referenceProblems(changes, current),
  );
  if (problems.length) throw invalid(problems, 'Your proposal could not be saved');
  if (changes.title && await titleTaken(proposal.cycle, changes.title)) {
    throw httpError(409, 'A topic with this title already exists in the catalogue.', [{ field: 'title', message: 'This title is already a topic' }]);
  }
  const updated = await BachelorProposal.findOneAndUpdate(
    { _id: proposal._id, status: P.PENDING },
    { $set: changes, $push: { history: { from: P.PENDING, to: P.PENDING, by: personSnapshot(student), note: 'Proposal edited' } } },
    { returnDocument: 'after', runValidators: true },
  ).populate(POPULATE).lean();
  if (!updated) throw httpError(409, 'The Coordinator decided on this proposal in the meantime. Reload the page.');
  return serializeProposal(updated);
}

/** POST /api/bachelor/student/proposals/:id/withdraw: withdraw a pending proposal before the deadline. */
export async function withdrawProposal(student, proposalId) {
  const proposal = await studentProposal(student, proposalId);
  const { view } = await studentCycleFor(student);
  assertProposalsOpen(view);
  const updated = await BachelorProposal.findOneAndUpdate(
    { _id: proposal._id, status: P.PENDING },
    { $set: { status: P.WITHDRAWN }, $push: { history: { from: P.PENDING, to: P.WITHDRAWN, by: personSnapshot(student), note: 'Withdrawn by the student' } } },
    { returnDocument: 'after' },
  ).populate(POPULATE).lean();
  if (!updated) {
    throw httpError(409, proposal.status === P.WITHDRAWN ? 'This proposal is already withdrawn.' : `This proposal was already ${PROPOSAL_STATUS_LABELS[proposal.status].toLowerCase()}, so it can't be withdrawn.`);
  }
  return serializeProposal(updated);
}

/* ------------------------------------------------------------------ */
/* Coordinator                                                          */
/* ------------------------------------------------------------------ */

/** GET /api/bachelor/cycles/:id/proposals?status=&major=&search= : the review queue (pending first, then newest). */
export async function listProposals(cycleId, query = {}) {
  const cycle = await loadCycle(cycleId);
  const filter = { cycle: cycle._id };
  const status = typeof query.status === 'string' && query.status ? query.status : '';
  if (status && !E.values(P).includes(status)) throw httpError(400, `Status must be one of: ${E.values(P).join(', ')}.`);
  if (status) filter.status = status;
  if (query.major) {
    if (!E.BACHELOR_MAJORS.includes(query.major)) throw httpError(400, 'Major must be CS or DMET.');
    filter.major = query.major;
  }
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search.length > 100) throw httpError(400, 'Search must be 100 characters or fewer.');
  if (search) {
    const contains = { $regex: search.split(/\s+/).map(escapeRegex).join('\\s+'), $options: 'i' };
    filter.$or = [{ title: contains }, { 'studentSnapshot.fullName': contains }, { 'studentSnapshot.studentId': contains }, { 'studentSnapshot.email': contains }];
  }
  const [proposals, counts] = await Promise.all([
    BachelorProposal.find(filter).populate(POPULATE).sort({ createdAt: -1 }).lean(),
    BachelorProposal.aggregate([{ $match: { cycle: cycle._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const order = (p) => (p.status === P.PENDING ? 0 : 1);
  return {
    proposals: proposals.sort((a, b) => order(a) - order(b)).map((p) => serializeProposal(p, { staff: true })),
    counts: Object.fromEntries([...E.values(P).map((s) => [s, 0]), ...counts.map((c) => [c._id, c.n])]),
    termName: cycle.termName,
  };
}

/** Students the supervisor already has in this cycle: accepted proposals (reserved topics). */
const supervisorLoad = (cycleId, supervisorId, session = null) => BachelorTopic.countDocuments({
  cycle: cycleId, supervisor: supervisorId, source: E.BACHELOR_TOPIC_SOURCES.PROPOSAL, status: E.BACHELOR_TOPIC_STATUS.OPEN,
}).session(session);

/** GET /api/bachelor/proposals/:id (Coordinator): the proposal, the student's standing and what accepting would hit. */
export async function getProposal(proposalId) {
  assertId(proposalId, 'proposal ID');
  const proposal = await BachelorProposal.findById(proposalId).populate(POPULATE).lean();
  if (!proposal) throw httpError(404, 'Proposal not found.');
  const cycle = await loadCycle(String(proposal.cycle));
  const stage = cycleStage(cycle);
  const student = await Student.findById(proposal.student).select('studentId fullName email major currentSemester studentType gpa accountStatus enrollmentStatus bachelorProjectRegistration').lean();
  const eligibility = student ? await studentEligibility(student, cycle) : { eligible: false, reason: 'The student account no longer exists.' };
  const load = await supervisorLoad(cycle._id, proposal.supervisor?._id);
  const pending = proposal.status === P.PENDING;
  return {
    ...serializeProposal(proposal, { staff: true }),
    termName: cycle.termName,
    stage,
    studentInfo: student ? {
      studentType: student.studentType, currentSemester: student.currentSemester, gpa: student.gpa ?? null, eligible: eligibility.eligible, eligibilityReason: eligibility.reason,
    } : null,
    supervisorLoad: { current: load, max: cycle.maxStudentsPerSupervisor ?? null },
    acceptProblem: pending ? acceptProblem({
      stage, eligible: eligibility.eligible, supervisorActive: proposal.supervisor?.isActive !== false, supervisorLoad: load, maxStudentsPerSupervisor: cycle.maxStudentsPerSupervisor,
    }) : null,
    canDecide: pending,
    canRevoke: proposal.status === P.ACCEPTED && stage !== E.BACHELOR_CYCLE_STAGES.RELEASED,
  };
}

function readNote(body, required, label) {
  const note = typeof body?.note === 'string' ? body.note.trim() : '';
  if (required && !note) throw httpError(400, `A note is required to ${label}.`, [{ field: 'note', message: 'Explain the decision to the student' }]);
  if (note.length > L.NOTE_MAX) throw httpError(400, `The note must be ${L.NOTE_MAX} characters or fewer.`);
  return note;
}

/**
 * PATCH /api/bachelor/proposals/:id/decision (Coordinator). Body: { decision: 'accepted' | 'rejected', note, title?, description? }.
 * Accept creates the reserved topic (capacity 1, the student's major, open) in the same transaction.
 */
export async function decideProposal(user, proposalId, body = {}) {
  assertId(proposalId, 'proposal ID');
  const { decision } = body;
  if (![P.ACCEPTED, P.REJECTED].includes(decision)) throw httpError(400, 'Decision must be "accepted" or "rejected".');
  const note = readNote(body, decision === P.REJECTED, 'reject a proposal');
  const by = personSnapshot(user);

  const proposal = await BachelorProposal.findById(proposalId).populate(POPULATE);
  if (!proposal) throw httpError(404, 'Proposal not found.');
  if (proposal.status !== P.PENDING) throw httpError(409, `This proposal has already been ${proposal.status}. Reload it to see the decision.`);
  const cycle = await loadCycle(String(proposal.cycle));

  // Accept: the Coordinator may fix the title or description first (B5).
  const edits = {};
  if (decision === P.ACCEPTED) {
    if (typeof body.title === 'string' && body.title.trim() !== proposal.title) edits.title = body.title.trim().replace(/\s+/g, ' ');
    if (typeof body.description === 'string' && body.description.trim() !== proposal.description) edits.description = body.description.trim();
    const editProblems = proposalFieldProblems({ ...proposal.toObject(), ...edits }, Object.keys(edits));
    if (editProblems.length) throw invalid(editProblems, 'The proposal could not be accepted');
    const student = await Student.findById(proposal.student).lean();
    const eligibility = student ? await studentEligibility(student, cycle) : { eligible: false };
    const problem = acceptProblem({
      stage: cycleStage(cycle),
      eligible: eligibility.eligible,
      supervisorActive: proposal.supervisor?.isActive !== false,
      supervisorLoad: await supervisorLoad(cycle._id, proposal.supervisor?._id),
      maxStudentsPerSupervisor: cycle.maxStudentsPerSupervisor,
    });
    if (problem) throw httpError(409, problem);
    if (await titleTaken(cycle._id, edits.title || proposal.title)) {
      throw httpError(409, 'A topic with this title already exists in the cycle. Change the title before accepting.', [{ field: 'title', message: 'This title is already a topic' }]);
    }
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const at = new Date();
      let topicId = null;
      if (decision === P.ACCEPTED) {
        const [topic] = await BachelorTopic.create([{
          cycle: cycle._id,
          title: edits.title || proposal.title,
          description: edits.description || proposal.description,
          majors: [proposal.major],
          supervisor: proposal.supervisor._id,
          coSupervisor: proposal.coSupervisor?._id ?? null,
          capacity: 1,
          type: proposal.type,
          location: proposal.location,
          partner: proposal.partner,
          skills: proposal.skills,
          recommendedCourses: [],
          status: E.BACHELOR_TOPIC_STATUS.OPEN,
          source: E.BACHELOR_TOPIC_SOURCES.PROPOSAL,
          reservedFor: proposal.student,
          proposal: proposal._id,
          publishedAt: at,
          createdBy: by,
          updatedBy: by,
        }], { session });
        topicId = topic._id;
        // Re-check the supervisor limit inside the transaction (two acceptances at once).
        const load = await supervisorLoad(cycle._id, proposal.supervisor._id, session);
        if (cycle.maxStudentsPerSupervisor != null && load > cycle.maxStudentsPerSupervisor) {
          throw httpError(409, `The supervisor already has ${load - 1} of ${cycle.maxStudentsPerSupervisor} students allowed in this cycle.`);
        }
      }
      const updated = await BachelorProposal.findOneAndUpdate(
        { _id: proposal._id, status: P.PENDING },
        {
          $set: { ...edits, status: decision, decision: { by, at, note }, topic: topicId },
          $push: { history: { from: P.PENDING, to: decision, by, at, note: note || (Object.keys(edits).length ? `Accepted with a changed ${Object.keys(edits).join(' and ')}` : undefined) } },
        },
        { session, runValidators: true },
      );
      if (!updated) throw httpError(409, 'Another Coordinator decided on this proposal at the same time. Reload it.');
      const accepted = decision === P.ACCEPTED;
      await notifyUsers([proposal.student], {
        type: E.NOTIFICATION_TYPES.BACHELOR_PROPOSAL_DECIDED,
        title: accepted ? 'Your bachelor topic proposal was accepted' : 'Your bachelor topic proposal was rejected',
        message: accepted
          ? `"${edits.title || proposal.title}" is now your reserved bachelor topic, so you don't need to rank.${note ? ` Note: ${note}` : ''}`
          : `"${proposal.title}" was rejected. Note: ${note}${proposalsOpen(cycleStage(cycle)) ? ' You can submit another proposal before the deadline, and you can still rank topics.' : ' You can still rank topics until the ranking deadline.'}`,
        link: '/student/bachelor/proposal',
        entity: { kind: 'BachelorProposal', id: proposal._id },
      }, session);
    });
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, 'A topic with this title already exists in the cycle. Change the title before accepting.');
    throw error;
  } finally {
    await session.endSession();
  }
  return getProposal(proposalId);
}

/** POST /api/bachelor/proposals/:id/revoke (Coordinator). Body: { note } (required). Before release only. */
export async function revokeProposal(user, proposalId, body = {}) {
  assertId(proposalId, 'proposal ID');
  const note = readNote(body, true, 'revoke a proposal');
  const proposal = await BachelorProposal.findById(proposalId).lean();
  if (!proposal) throw httpError(404, 'Proposal not found.');
  if (proposal.status !== P.ACCEPTED) throw httpError(409, 'Only an accepted proposal can be revoked.');
  const cycle = await BachelorCycle.findById(proposal.cycle);
  if (cycleStage(cycle) === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'The cycle has been released. Change the student\'s assignment instead.');
  const by = personSnapshot(user);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const at = new Date();
      const updated = await BachelorProposal.findOneAndUpdate(
        { _id: proposal._id, status: P.ACCEPTED },
        { $set: { status: P.REVOKED, decision: { by, at, note } }, $push: { history: { from: P.ACCEPTED, to: P.REVOKED, by, at, note } } },
        { session },
      );
      if (!updated) throw httpError(409, 'This proposal changed in the meantime. Reload it.');
      await BachelorTopic.updateOne(
        { _id: proposal.topic, status: { $ne: E.BACHELOR_TOPIC_STATUS.WITHDRAWN } },
        { $set: { status: E.BACHELOR_TOPIC_STATUS.WITHDRAWN, withdrawal: { at, by, note: `Proposal revoked: ${note}` }, updatedBy: by }, $inc: { __v: 1 } },
        { session },
      );
      const canRank = [E.BACHELOR_CYCLE_STAGES.OPEN, E.BACHELOR_CYCLE_STAGES.RANKING_ONLY].includes(cycleStage(cycle, at));
      await notifyUsers([proposal.student], {
        type: E.NOTIFICATION_TYPES.BACHELOR_PROPOSAL_DECIDED,
        title: 'Your accepted bachelor proposal was revoked',
        message: `"${proposal.title}" is no longer reserved for you. Note: ${note}${canRank ? ' Rank the topics you want before the ranking deadline.' : ''}`,
        link: canRank ? '/student/bachelor/ranking' : '/student/bachelor/proposal',
        entity: { kind: 'BachelorProposal', id: proposal._id },
      }, session);
    });
  } finally {
    await session.endSession();
  }
  return getProposal(proposalId);
}


/** GET /api/bachelor/student/proposal-options: active doctors (supervisors), TAs (co-supervisors) and the form's limits. */
export async function proposalOptions(student) {
  await studentCycleFor(student);
  const instructors = await Instructor.find({ isActive: true }).select('fullName email kind department').sort({ fullName: 1 }).lean();
  const view = (i) => ({ id: i._id, fullName: i.fullName, email: i.email, department: i.department || null });
  return {
    doctors: instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.DOCTOR).map(view),
    tas: instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.TA).map(view),
    types: Object.entries(TOPIC_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    locations: Object.entries(TOPIC_LOCATION_LABELS).map(([value, label]) => ({ value, label })),
    limits: L,
  };
}
