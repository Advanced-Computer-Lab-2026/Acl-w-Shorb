import { ScheduleActivity, Student } from '../models/index.js';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { escapeRegex } from './studentDirectory.js';

export const HISTORY_ACTIONS = [E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED, E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED];
export const HISTORY_FIELDS = 'student studentId studentName action scheduleRevision actor at reason term';

// A calendar day is interpreted in the university timezone, including Cairo DST.
export function cairoMidnight(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw httpError(400, 'Dates must use YYYY-MM-DD');
  const utc = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== day) throw httpError(400, 'Invalid calendar date');
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const localDay = (time) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(time)).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  // Find the first instant of the day. Egypt's spring DST change skips midnight.
  let low = utc - 86400000;
  let high = utc + 86400000;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (localDay(middle) < day) low = middle + 1; else high = middle;
  }
  return new Date(low);
}

export function historyFilter(query = {}) {
  const filter = { action: { $in: HISTORY_ACTIONS } };
  if (query.action) {
    if (!HISTORY_ACTIONS.includes(query.action)) throw httpError(400, 'Action must be processed or reopened');
    filter.action = query.action;
  }
  if (query.student) {
    if (typeof query.student !== 'string' || !/^[a-f\d]{24}$/i.test(query.student)) throw httpError(400, 'Invalid student ID');
    filter.student = query.student;
  }
  const search = String(query.search || '').trim();
  if (search.length > 150) throw httpError(400, 'Search must be 150 characters or fewer');
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ studentId: pattern }, { 'actor.fullName': pattern }, { 'actor.email': pattern }];
  }
  if (query.from || query.to) {
    filter.at = {};
    if (query.from) filter.at.$gte = cairoMidnight(String(query.from));
    if (query.to) {
      cairoMidnight(String(query.to));
      const next = new Date(Date.parse(`${query.to}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
      filter.at.$lt = cairoMidnight(next);
    }
    if (query.from && query.to && query.from > query.to) throw httpError(400, 'Start date must not be after end date');
  }
  return filter;
}

export async function assertHistoryStudent(studentId) {
  if (!studentId) return null;
  const student = await Student.findById(studentId).select('studentId fullName studentType').lean();
  if (!student) throw httpError(404, 'Student not found');
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) throw httpError(403, 'This history is for advising students');
  return { id: student._id, studentId: student.studentId, fullName: student.fullName };
}

export async function listScheduleActivity(query) {
  const filter = historyFilter(query);
  const page = Number(query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw httpError(400, 'Invalid page number');
  const student = await assertHistoryStudent(query.student);
  const [total, entries] = await Promise.all([
    ScheduleActivity.countDocuments(filter),
    ScheduleActivity.find(filter).select(HISTORY_FIELDS).sort({ at: -1, _id: -1 }).skip((page - 1) * 25).limit(25).lean(),
  ]);
  return { entries, total, page, pageSize: 25, student, timezone: 'Africa/Cairo' };
}

export function activityCsvRow(entry) {
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [entry.studentId, entry.studentName, entry.action, entry.scheduleRevision, entry.actor?.fullName,
    entry.actor?.email, entry.actor?.role, new Date(entry.at).toISOString(), entry.reason].map(cell).join(',') + '\r\n';
}
