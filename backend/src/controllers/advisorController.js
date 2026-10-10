// Reqs 11-13: Coordinator adds / removes an advisor by GUC email, and the advisor is emailed.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { User, Staff, Student } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { sendAdvisorMembershipEmail } from '../services/emailService.js';

function readAdvisorEmail(value) {
    const email = String(value ?? '').trim().toLowerCase();
    if (!email) throw httpError(400, 'Email is required');
    if (!email.endsWith(E.EMAIL_DOMAINS.STAFF)) {
        throw httpError(400, `Email must end in ${E.EMAIL_DOMAINS.STAFF}`);
    }
    return email;
}

async function findAdvisor(email, { allowInactive = false } = {}) {
    const advisor = await User.findOne({ email, role: E.ROLES.ADVISOR });
    if (!advisor) throw httpError(404, 'No advisor found with this email');
    if (!allowInactive && advisor.accountStatus === E.ACCOUNT_STATUS.INACTIVE) {
        throw httpError(400, 'This advisor account is deactivated');
    }
    return advisor;
}

// Flips advising membership and logs the event in one conditional update, so two clicks (or two
// coordinators) can't both add/remove the same advisor. Returns null if it was already in that state.
function setMembership(advisor, isMember, by, session) {
    return Staff.findOneAndUpdate(
        { _id: advisor._id, role: E.ROLES.ADVISOR, 'advising.isMember': isMember ? { $ne: true } : true },
        {
            $set: { 'advising.isMember': isMember },
            $push: { 'advising.history': { action: isMember ? 'added' : 'removed', by, at: new Date() } },
        },
        { new: true, session },
    );
}

// Students currently assigned to this advisor, e.g. to warn the Coordinator before removing them.
function countAssignedStudents(advisorId) {
    return Student.countDocuments({ assignedAdvisor: advisorId });
}

// Req 12: a removed advisor can't keep advising, so their students become unassigned and wait for a
// new advisor (Req 14). The open advisorHistory entry is closed, not deleted, and schedules, requests,
// plans and ScheduleActivity are never touched, so the advisor's previous actions stay in the history.
async function unassignStudents(advisorId, by, session) {
    const now = new Date();
    const result = await Student.updateMany(
        { assignedAdvisor: advisorId },
        {
            $set: {
                assignedAdvisor: null,
                'advisorHistory.$[open].unassignedAt': now,
                'advisorHistory.$[open].unassignedBy': by,
            },
        },
        { arrayFilters: [{ 'open.advisor': advisorId, 'open.unassignedAt': null }], session },
    );
    return result.modifiedCount;
}

// Req 13: emails the advisor about the change that was just saved.
// A failed email must never undo the add/remove, so errors are only logged. Returns whether it was sent.
async function notifyAdvisor(advisor, action) {
    const history = advisor.advising.history;
    const entry = history[history.length - 1];
    try {
        await sendAdvisorMembershipEmail(advisor, action);
        entry.emailNotifiedAt = new Date();
        await advisor.save();
        return true;
    } catch (err) {
        console.error(`Could not email ${advisor.email}:`, err.message);
        return false;
    }
}

// GET /api/advisors — every advisor account, for pickers such as the student directory's advisor
// filter (Req 52) and assigning advisors (Req 14). inAdvising = member of the advising system (Req 11).
export async function listAdvisors(req, res) {
  const advisors = await User.find({ role: E.ROLES.ADVISOR })
    .select('fullName email department accountStatus advising.isMember')
    .sort({ fullName: 1 })
    .lean();
  const counts = await Student.aggregate([
    { $match: { assignedAdvisor: { $in: advisors.map((a) => a._id) } } },
    { $group: { _id: '$assignedAdvisor', count: { $sum: 1 } } },
  ]);
  const countFor = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({
    advisors: advisors.map((a) => ({
      id: a._id,
      fullName: a.fullName,
      email: a.email,
      department: a.department,
      accountStatus: a.accountStatus,
      inAdvising: Boolean(a.advising?.isMember),
      assignedStudentCount: countFor.get(String(a._id)) ?? 0,
    })),
  });
}

// GET /api/advisors/lookup?email=...  → shows the advisor's full name for a valid email (Req 11).
// Deactivated advisors are found too, so they can still be removed by email (Req 12); adding them
// is refused by addAdvisor.
export async function lookupAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.query.email), { allowInactive: true });
    res.json({
        fullName: advisor.fullName,
        email: advisor.email,
        alreadyMember: Boolean(advisor.advising?.isMember),
        accountStatus: advisor.accountStatus,
        assignedStudentCount: await countAssignedStudents(advisor._id),
    });
}

// POST /api/advisors  { email }  → adds the advisor to the advising system
export async function addAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.body.email));
    if (advisor.advising?.isMember) throw httpError(409, 'This advisor is already in the advising system');

    const updated = await setMembership(advisor, true, req.user._id);
    if (!updated) throw httpError(409, 'This advisor is already in the advising system');

    const emailSent = await notifyAdvisor(updated, 'added');

    res.status(201).json({ message: `${updated.fullName} was added as an advisor`, advisor: updated, emailSent });
}

// DELETE /api/advisors/:email  → removes the advisor from the advising system (Req 12)
// Flips isMember, logs the event and unassigns their students in one transaction, so a student is never
// left with an advisor who is no longer in the advising system. Nothing is deleted.
export async function removeAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.params.email), { allowInactive: true });
    if (!advisor.advising?.isMember) throw httpError(409, 'This advisor is not in the advising system');

    let updated;
    let unassignedStudents = 0;
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            updated = await setMembership(advisor, false, req.user._id, session);
            if (!updated) throw httpError(409, 'This advisor is not in the advising system');
            unassignedStudents = await unassignStudents(advisor._id, req.user._id, session);
        });
    } finally {
        await session.endSession();
    }

    const emailSent = await notifyAdvisor(updated, 'removed');

    const students = unassignedStudents === 1 ? '1 student is' : `${unassignedStudents} students are`;
    res.json({
        message: `${updated.fullName} was removed from the advising system${unassignedStudents ? `; ${students} now unassigned` : ''}`,
        advisor: updated,
        emailSent,
        unassignedStudents,
    });
}
