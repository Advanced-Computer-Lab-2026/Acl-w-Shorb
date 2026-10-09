import * as E from '../constants/index.js';
import {CourseAttempt} from  '../models/AcademicRecord.js';

// GET /api/academicRecord/:studentId/courses/current
export async function getCurrentCourses (req, res) {
  try {
    const attempts = await CourseAttempt.find({
      student: req.params.studentId,
      result: E.ATTEMPT_RESULTS.IN_PROGRESS 
    }).select('course courseCode courseName creditHours term');

    const totalCreditHours = attempts.reduce((sum, attempt) => sum + attempt.creditHours, 0);

    res.json({ courses: attempts, totalCreditHours });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch current enrolled courses' });
  }
};