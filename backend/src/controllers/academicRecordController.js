import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import Schedule from '../models/Schedule.js';
import { Student } from '../models/User.js';
import { activeTermFor } from '../services/scheduleService.js';
import httpError from '../utils/httpError.js';
import { studentScheduleVisibility } from '../services/studentScheduleVisibility.js';

// Registered courses come from the schedule the student can see (Req 32), not the transcript,
// so a student assigned to a template sees their courses straight away.
// GET /api/academicRecord/:studentId/courses/current
export async function getCurrentCourses(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID');
  if (req.user.role === E.ROLES.STUDENT && String(req.user._id) !== studentId) {
    throw httpError(403, 'You can only view your own registered courses');
  }

  const student = await Student.findById(studentId).select('studentType workflow.term').lean();
  if (!student) throw httpError(404, 'Student not found');

  // Match My Schedule: an advising student may still be working in their workflow term
  // while the global current-term transition is being synchronized.
  const termId = await activeTermFor(student);
  const schedule = await Schedule.findOne({ student: studentId, term: termId, ...studentScheduleVisibility(student) })
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .populate('items.course', 'name');

  const courses = (schedule?.items || []).map((item) => ({
    _id: item._id,
    course: item.course?._id,
    courseCode: item.courseCode,
    courseName: item.course?.name,
    creditHours: item.creditHours,
    term: termId,
  }));
  const totalCreditHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  res.json({ courses, totalCreditHours });
}
