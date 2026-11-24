// Req 14: Coordinator assigns or reassigns an advisor to an advising student.
import mongoose from 'mongoose';
import { notify } from '../services/notificationService.js';
import * as E from '../constants/index.js';
import { User, Student } from '../models/User.js';
import httpError from '../utils/httpError.js';

// GET /api/students/me/advisor — Req 15: an advising student sees only their advisor's name and GUC email.
export async function getMyAdvisor(req, res) {
    const student = req.user; // loaded by requireAuth
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
        throw httpError(403, 'Only advising students have an assigned advisor');
    }

    await student.populate({ path: 'assignedAdvisor', select: 'fullName email' });
    if (!student.assignedAdvisor) {
        return res.json({ advisor: null, message: 'No advisor has been assigned to you yet' });
    }

    res.json({
        advisor: {
            fullName: student.assignedAdvisor.fullName,
            email: student.assignedAdvisor.email,
        },
    });
}

// GET /api/students/advisor-options — choices for the directory's Advisor filter (Req 8, 52).
// Advisors in the advising system (Req 11), plus anyone removed from it (Req 12) who still has advising
// students assigned, so those students stay filterable. Accounts that never joined advising and have
// no students are left out.
export async function getAdvisorFilterOptions(req, res) {
  const assigned = await Student.distinct('assignedAdvisor', {
    studentType: E.STUDENT_TYPES.ADVISING, assignedAdvisor: { $ne: null },
  });
  const advisors = await User.find({
    role: E.ROLES.ADVISOR,
    $or: [{ 'advising.isMember': true }, { _id: { $in: assigned } }],
  }).select('fullName advising.isMember').sort({ fullName: 1 }).lean();

  const withStudents = new Set(assigned.map(String));
  res.json({
    advisors: advisors.map((a) => ({
      id: a._id,
      fullName: a.fullName,
      inAdvising: Boolean(a.advising?.isMember),
      hasAssignedStudents: withStudents.has(String(a._id)),
    })),
  });
}

// PUT /api/students/:id/advisor  { advisorEmail }
// Only touches assignedAdvisor + advisorHistory. Schedule, requests and plans are never modified.
export async function assignAdvisor(req, res) {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid student id');

    const email = String(req.body.advisorEmail ?? '').trim().toLowerCase();
    if (!email) throw httpError(400, 'Advisor email is required');

    const student = await Student.findById(id);
    if (!student) throw httpError(404, 'Student not found');
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
        throw httpError(400, 'Advisors can only be assigned to advising students');
    }

    const advisor = await User.findOne({ email, role: E.ROLES.ADVISOR });
    if (!advisor) throw httpError(404, 'No advisor found with this email');
    if (advisor.accountStatus !== E.ACCOUNT_STATUS.ACTIVE) throw httpError(400, 'This advisor account is deactivated');
    if (!advisor.advising?.isMember) throw httpError(400, 'This advisor is not in the advising system');

    if (String(student.assignedAdvisor) === String(advisor._id)) {
        throw httpError(409, 'This advisor is already assigned to the student');
    }

    // Reassignment: close the current history entry instead of deleting it.
    const current = student.advisorHistory.find((h) => !h.unassignedAt);
    if (current) {
        current.unassignedAt = new Date();
        current.unassignedBy = req.user._id;
    }
    student.advisorHistory.push({ advisor: advisor._id, assignedBy: req.user._id });
    student.assignedAdvisor = advisor._id;
    await mongoose.connection.transaction(async (session) => {
      await student.save({ session });
      await notify(E.NOTIFICATION_TYPES.ADVISOR_ASSIGNED_STUDENT, {
        studentId: student._id, advisorId: advisor._id,
        entity: { kind: 'User', id: student._id },
        occurrence: student.advisorHistory.at(-1).assignedAt.toISOString(),
        message: `${student.fullName} (${student.studentId}) was assigned to you for advising.`,
      }, { session });
    });

    await student.populate({ path: 'assignedAdvisor', select: 'fullName email' });
    res.json({
        message: `${advisor.fullName} is now the advisor of ${student.fullName}`,
        assignedAdvisor: student.assignedAdvisor,
        advisorHistory: student.advisorHistory,
    });
}
