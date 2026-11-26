import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ScheduleActivity, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';

const HISTORY_ACTIONS = [
  E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED,
  E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED,
];
const DAY_MS = 86_400_000;
const cairoDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short' });

// Find the first instant of the Cairo calendar day, including days that start with a DST jump.
function cairoDayStart(day) {
  const calendarDay = day.getUTCFullYear() * 10000 + (day.getUTCMonth() + 1) * 100 + day.getUTCDate();
  let low = day.getTime() - DAY_MS;
  let high = day.getTime() + DAY_MS;
  while (low < high) {
    const midpoint = Math.floor((low + high) / 2);
    if (Number(cairoDate.format(midpoint).replaceAll('-', '')) < calendarDay) low = midpoint + 1;
    else high = midpoint;
  }
  return new Date(low);
}

function parseDate(value, label) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw httpError(400, `${label} must use YYYY-MM-DD format.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || value.startsWith('0000')) {
    throw httpError(400, `${label} is invalid.`);
  }
  return date;
}

function activityFilters({ action, from, to } = {}) {
  const filter = { action: { $in: HISTORY_ACTIONS } };
  if (action) {
    if (!HISTORY_ACTIONS.includes(action)) throw httpError(400, 'Invalid schedule activity action.');
    filter.action = action;
  }

  const fromDate = parseDate(from, 'The start date');
  const toDate = parseDate(to, 'The end date');
  if (fromDate && toDate && fromDate > toDate) {
    throw httpError(400, 'The start date must be on or before the end date.');
  }
  if (fromDate || toDate) {
    filter.at = {};
    if (fromDate) filter.at.$gte = cairoDayStart(fromDate);
    if (toDate) {
      const exclusiveEnd = new Date(toDate);
      exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
      filter.at.$lt = cairoDayStart(exclusiveEnd);
    }
  }
  return filter;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function searchFilter(value) {
  if (value == null || value === '') return {};
  const search = String(value).trim();
  if (!search) return {};
  if (search.length > 100) throw httpError(400, 'Search must be 100 characters or fewer.');
  const pattern = new RegExp(escapeRegex(search), 'i');
  return {
    $or: [
      { studentId: pattern },
      { 'actor.fullName': pattern },
      { 'actor.email': pattern },
    ],
  };
}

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

export async function getScheduleActivityHistory(studentId = null, options = {}) {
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
    ...activityFilters(options),
    ...searchFilter(options.search),
  })
    .select('studentId action scheduleRevision actor at reason')
    .sort({ at: -1, _id: -1 })
    .lean();

  return activities.map(formatActivity);
}
