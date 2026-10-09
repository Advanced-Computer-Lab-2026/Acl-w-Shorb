import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import Schedule from '../models/Schedule.js';
import { getCurrentTerm } from '../services/termService.js';
import httpError from '../utils/httpError.js';

// Registered courses come from the schedule the student can see (Req 32), not the transcript,
// so a student assigned to a template sees their courses straight away.
const VISIBLE_STATES = [E.SCHEDULE_STATES.PROCESSED, E.SCHEDULE_STATES.READY_FOR_REVIEW];

// GET /api/academicRecord/:studentId/courses/current
export async function getCurrentCourses(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID');
  if (req.user.role === E.ROLES.STUDENT && String(req.user._id) !== studentId) {
    throw httpError(403, 'You can only view your own registered courses');
  }

  const term = await getCurrentTerm();
  const schedule = await Schedule.findOne({ student: studentId, term: term._id, state: { $in: VISIBLE_STATES } })
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .populate('items.course', 'name');

  const courses = (schedule?.items || []).map((item) => ({
    _id: item._id,
    course: item.course?._id,
    courseCode: item.courseCode,
    courseName: item.course?.name,
    creditHours: item.creditHours,
    term: term._id,
  }));
  const totalCreditHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  res.json({ courses, totalCreditHours });
}
