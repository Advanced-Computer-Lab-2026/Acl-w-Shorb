import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { User, Student } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { WorkflowService } from '../services/workflowService.js';
import { studentDirectoryFilter, assertStudentDirectoryAccess } from '../services/studentAccess.js';

/**
 * Student directory for Coordinators and Admins, with advising-only access for Advisors.
 * Implements student listing, search, filtering, and profile lookup.
 */
export const getStudents = async (req, res) => {

  try {
    const {
      search,
      studentType,
      advisor,
      major,
      semester,
      standing,
      status,
      blockingStep,
      accountStatus
    } = req.query;

    const query = studentDirectoryFilter(req.user, studentType);

    // --- Req 7: Search Logic ---
    if (search) {
      query.$or = [
        { studentId: { $regex: search, $options: 'i' } },
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    // --- advisor text search ---
    if (advisor) {
      const matchingAdvisors = await User.find({
        role: E.ROLES.ADVISOR,
        fullName: { $regex: advisor, $options: 'i' }
      }).select('_id').lean();

      const advisorIds = matchingAdvisors.map(adv => adv._id);
      query.assignedAdvisor = { $in: advisorIds };
    }

    // --- Req 8: Filtering Logic ---
    if (major) query.major = major;
    if (semester) query.currentSemester = parseInt(semester);
    if (standing) query.academicStanding = standing;
    if (status) query['workflow.status'] = status;
    if (blockingStep) query['workflow.blockingStep'] = blockingStep;
    if (accountStatus) query.accountStatus = accountStatus;

    const students = await Student.find(query)
      .select('fullName email studentId studentType major currentSemester assignedAdvisor workflow accountStatus')
      .populate('assignedAdvisor', 'fullName')
      .lean();

    const results = students.map(student => {
      const { status, blockingStep } = WorkflowService.calculateStatus(student);

      return {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        studentType: student.studentType,
        major: student.major,
        currentSemester: student.currentSemester,
        assignedAdvisor: student.assignedAdvisor,
        workflowStatus: status,
        blockingStep: blockingStep,
        lastUpdate: student.workflow?.updatedAt || null,
        accountStatus: student.accountStatus
      };
    });

    res.status(200).json({
      success: true,
      count: results.length,
      data: results,
    });
  } catch (error) {
    throw error;
  }
};

export const getStudentById = async (req, res) => {
  try {
    const { id } = req.params;
    const student = await Student.findById(id).populate('assignedAdvisor', 'fullName').lean();

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

    assertStudentDirectoryAccess(req.user, student);
    const { status, blockingStep } = WorkflowService.calculateStatus(student);

    res.status(200).json({
      success: true,
      data: {
        ...student,
        calculatedStatus: status,
        calculatedBlockingStep: blockingStep,
      },
    });
  } catch (error) {
    throw error;
  }
};

export async function getMyProfile(req, res) {
  const user = req.user;

  if (user.role === E.ROLES.STUDENT) {
    await user.populate({
      path: 'assignedAdvisor',
      select: 'fullName email role',
    });

    return res.json({
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus,
      studentId: user.studentId,
      studentType: user.studentType,
      faculty: user.faculty,
      major: user.major,
      currentSemester: user.currentSemester,
      enrollmentStatus: user.enrollmentStatus,
      academicStanding: user.academicStanding,
      gpa: user.gpa,
      completedCreditHours: user.completedCreditHours,
      assignedAdvisor: user.assignedAdvisor
        ? {
            fullName: user.assignedAdvisor.fullName,
            email: user.assignedAdvisor.email,
            role: user.assignedAdvisor.role,
          }
        : null,
      scheduleStatus: user.workflow
        ? {
            status: user.workflow.status,
            blockingStep: user.workflow.blockingStep,
            updatedAt: user.workflow.updatedAt,
          }
        : null,
    });
  }

  return res.json({
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    accountStatus: user.accountStatus,
    title: user.title,
    department: user.department,
    advising: user.advising
      ? { isMember: user.advising.isMember }
      : null,
  });
}

export async function updateAccountStatus(req, res) {
  const { id } = req.params;
  const { status } = req.body;

  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid user id');
  if (!Object.values(E.ACCOUNT_STATUS).includes(status)) {
    throw httpError(400, `Status must be one of: ${Object.values(E.ACCOUNT_STATUS).join(', ')}`);
  }
  if (String(req.user._id) === id) {
    throw httpError(400, 'You cannot change the status of your own account');
  }

  const user = await User.findById(id);
  if (!user) throw httpError(404, 'User not found');
  if (user.accountStatus === status) throw httpError(409, `Account is already ${status}`);

  user.accountStatus = status;
  user.accountStatusChangedAt = new Date();
  user.accountStatusChangedBy = req.user._id;
  await user.save();

  res.json({
    message: `Account ${status === E.ACCOUNT_STATUS.ACTIVE ? 'activated' : 'deactivated'}`,
    user,
  });
}

export async function searchStudents(req, res) {
    try {
        const { q } = req.query;
        if (!q || !q.trim()) return res.json({ students: [] });

        const queryRegex = new RegExp(q.trim(), 'i');
        const students = await User.find({
            role: { $in: ['student', 'STUDENT'] },
            $or: [
                { fullName: queryRegex },
                { email: queryRegex },
                { studentId: queryRegex },
            ],
        })
        .select('_id fullName email studentId major studentType faculty assignedAdvisor')
        .limit(10)
        .lean();

        const formattedStudents = students.map((s) => ({
            _id: s._id,
            fullName: s.fullName,
            email: s.email,
            studentId: s.studentId,
            major: s.major,
            faculty: s.faculty,
            isAdvising: s.studentType === 'advising' || Boolean(s.isAdvising),
            assignedAdvisor: s.assignedAdvisor
        }));

        res.json({ students: formattedStudents });
    } catch (error) {
        res.status(500).json({ message: 'An error occurred while searching for students.' });
    }
}
