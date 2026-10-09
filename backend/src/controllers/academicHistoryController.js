import { getStudentAcademicHistory } from '../services/courseHistoryService.js';
import mongoose from 'mongoose';
import { Student } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { assertStudentHistoryAccess } from '../services/studentAccess.js';

// GET /api/users/me/academic-history. Identity always comes from the auth cookie.
export async function getMyAcademicHistory(req, res) {
  res.json(await getStudentAcademicHistory(req.user._id));
}

// Staff access is scoped independently of the student's self-service endpoint.
export async function getAcademicHistoryForStudent(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid student ID');
  const student = await Student.findById(req.params.id).select('studentType').lean();
  if (!student) throw httpError(404, 'Student not found');
  assertStudentHistoryAccess(req.user, student);
  res.json(await getStudentAcademicHistory(student._id));
}
