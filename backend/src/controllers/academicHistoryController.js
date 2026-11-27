import { getStudentAcademicHistory } from '../services/courseHistoryService.js';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Student } from '../models/User.js';
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import { assertStudentHistoryAccess } from '../services/studentAccess.js';

// GET /api/users/me/academic-history. Identity always comes from the auth cookie.
// Req 54, 55: academic history and transcripts are for advising students (their own only).
export async function getMyAcademicHistory(req, res) {
  if (req.user.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Academic history is available to advising students.');
  }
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
