import { Student } from '../models/User.js';
import { WorkflowService } from '../services/workflowService.js';
import * as E from '../constants/index.js';

/**
 * StudentController handles the management of students for Coordinators and Admins.
 * Implements requirements 6, 7, 8, and 9 from Book1.csv.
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

    const query = {};

    // --- Req 7: Search Logic ---
    if (search) {
      query.$text = { $search: search };
    }

    // --- Req 8: Filtering Logic ---
    if (studentType) query.studentType = studentType;
    if (advisor) query.assignedAdvisor = advisor;
    if (major) query.major = major;
    if (semester) query.currentSemester = parseInt(semester);
    if (standing) query.academicStanding = standing;
    if (status) query['workflow.status'] = status;
    if (blockingStep) query['workflow.blockingStep'] = blockingStep;
    if (accountStatus) query.accountStatus = accountStatus;

    const students = await Student.find(query)
      .select('fullName email studentId studentType major currentSemester assignedAdvisor workflow accountStatus')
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

    const student = await Student.findById(id).lean();

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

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
