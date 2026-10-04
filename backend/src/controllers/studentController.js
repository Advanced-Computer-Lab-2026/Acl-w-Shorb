import * as E from '../constants/index.js';
import { Student } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { getStudentAcademicHistory } from '../services/courseHistoryService.js';

function accessFilter(user) {
  return user.role === E.ROLES.ADVISOR ? { assignedAdvisor: user._id } : {};
}

function publicStudent(student) {
  return {
    id: String(student._id),
    studentId: student.studentId,
    fullName: student.fullName,
    major: student.major,
    currentSemester: student.currentSemester,
  };
}

// GET /api/students/search?name=ye — prefix search, limited to students this user may view.
export async function searchStudents(req, res) {
  const name = String(req.query.name ?? '').trim();
  if (name.length < 2) throw httpError(400, 'Enter at least 2 letters to search by name');
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const students = await Student.find({
    ...accessFilter(req.user),
    accountStatus: E.ACCOUNT_STATUS.ACTIVE,
    fullName: { $regex: `^${escapedName}`, $options: 'i' },
  })
    .select('studentId fullName major currentSemester')
    .sort({ fullName: 1, studentId: 1 })
    .lean();

  res.json(students.map(publicStudent));
}

// GET /api/students/lookup?studentId=... — exact institutional student ID lookup.
export async function lookupStudentById(req, res) {
  const studentId = String(req.query.studentId ?? '').trim();
  if (!studentId) throw httpError(400, 'Enter a student ID');
  const student = await Student.findOne({
    ...accessFilter(req.user),
    accountStatus: E.ACCOUNT_STATUS.ACTIVE,
    studentId,
  })
    .select('studentId fullName major currentSemester')
    .lean();

  if (!student) throw httpError(404, 'No accessible student was found with that ID');
  res.json(publicStudent(student));
}

// GET /api/students/:id/academic-history — rechecks access for the selected record.
export async function getSelectedStudentAcademicHistory(req, res) {
  const student = await Student.findOne({
    _id: req.params.id,
    ...accessFilter(req.user),
    accountStatus: E.ACCOUNT_STATUS.ACTIVE,
  }).select('_id');

  if (!student) throw httpError(404, 'Student not found or you do not have access to this student');
  res.json(await getStudentAcademicHistory(student._id));
}
