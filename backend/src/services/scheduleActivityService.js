import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ScheduleActivity, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';

const HISTORY_ACTIONS = [
  E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED,
  E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED,
];

function formatActivity(activity) {
  return {
    id: activity._id,
    studentId: activity.studentId,
    action: activity.action,
    scheduleVersion: activity.scheduleRevision,
    staff: {
      fullName: activity.actor.fullName,
      email: activity.actor.email,
      role: activity.actor.role,
    },
    occurredAt: activity.at,
    ...(activity.action === E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED
      ? { reopeningReason: activity.reason }
      : {}),
  };
}

async function advisingStudentIds() {
  return Student.find({ studentType: E.STUDENT_TYPES.ADVISING })
    .select('_id')
    .lean();
}

export async function getScheduleActivityHistory(studentId = null) {
  let studentFilter;

  if (studentId) {
    if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');

    const student = await Student.findById(studentId).select('studentType').lean();
    if (!student) throw httpError(404, 'Student not found.');
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
      throw httpError(409, 'Schedule activity history is only available for advising students.');
    }

    studentFilter = student._id;
  } else {
    const students = await advisingStudentIds();
    studentFilter = { $in: students.map((student) => student._id) };
  }

  const activities = await ScheduleActivity.find({
    student: studentFilter,
    action: { $in: HISTORY_ACTIONS },
  })
    .select('studentId action scheduleRevision actor at reason')
    .sort({ at: -1, _id: -1 })
    .lean();

  return activities.map(formatActivity);
}
