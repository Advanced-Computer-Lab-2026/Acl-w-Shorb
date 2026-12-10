import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseOffering, ExitExamRequest, ExtraHoursRequest, GraduationPlan,
  MandatoryCourseRemovalRequest, SlotChangeRequest, Student,
} from '../models/index.js';
import { ymdIn, zonedToUtc } from './calendarService.js';
import { buildPlanReviewFilter } from './graduationPlanReviewService.js';
import { openScheduleCount } from './notificationJobs.js';
import { slotChangeStudentScope } from './slotChangeRequestReviewService.js';
import { getCurrentTerm } from './termService.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';

const DAY = 24 * 60 * 60_000;
const CAIRO = 'Africa/Cairo';
const newInLastHour = (at, now) => at <= now && now - at < 60 * 60_000;
const dateTime = (date, zone = CAIRO) => new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, dateStyle: 'medium', timeStyle: 'short',
}).format(date);

function dayBefore(date, now) {
  return date > now && newInLastHour(+date - DAY, now);
}

async function activeTerm(user) {
  return user.workflow?.term ? AcademicTerm.findById(user.workflow.term).lean() : getCurrentTerm({ required: false });
}

async function closingReminder(user, now, option) {
  const isSwap = user.role === E.ROLES.STUDENT && user.studentType === E.STUDENT_TYPES.NORMAL;
  const term = await activeTerm(user);
  if (!term) return [];
  const closes = effectiveDeadline(term, isSwap ? E.TERM_DEADLINES.SWAP : E.TERM_DEADLINES.ADVISING);
  if (!dayBefore(closes, now)) return [];
  const zone = term.timezone || CAIRO;
  const when = dateTime(closes, zone);
  const id = `${term._id}:${closes.toISOString()}`;
  if (option === 'closingDeadlines') {
    return [{ id, expiresAt: closes, text: `${isSwap ? 'Schedule swap' : 'Advising'} closes on ${when} (${zone}) for ${term.name}.` }];
  }
  const count = await openScheduleCount(term._id, user);
  return count ? [{ id, expiresAt: closes, text: `Advising closes on ${when} (${zone}). ${count} of your assigned students have unfinished schedules.` }] : [];
}

async function slotChanges(user, now) {
  const studentScope = { ...slotChangeStudentScope(user), accountStatus: E.ACCOUNT_STATUS.ACTIVE };
  const ids = await Student.distinct('_id', studentScope);
  if (!ids.length) return [];
  const filter = { student: { $in: ids }, status: E.SLOT_CHANGE_STATUS.PENDING, createdAt: { $lte: new Date(now - DAY) } };
  const requests = await SlotChangeRequest.find(filter)
    .select('student courseCode createdAt').sort({ createdAt: 1, _id: 1 }).lean();
  return requests.map(row => ({
    id: row._id,
    // Keep the receipt while an old request can still appear in the queue.
    keep: true,
    validate: async () => Boolean(await Student.exists({ ...studentScope, _id: row.student })
      && await SlotChangeRequest.exists({ ...filter, _id: row._id, student: row.student })),
    text: `A slot change for ${row.courseCode} has been waiting since ${dateTime(row.createdAt)} (Cairo). Review it in Compass. Reference ${row._id}.`,
  }));
}

async function reviews(user, now) {
  const day = ymdIn(now, CAIRO);
  if (!newInLastHour(zonedToUtc(day, '09:00:00', CAIRO), now)) return [];
  const advisingIds = await Student.distinct('_id', slotChangeStudentScope(user));
  const pending = { 'decision.status': E.DECISION_STATUS.PENDING };
  const types = [
    ['Exit exams', ExitExamRequest, pending, 'createdAt'],
    ['Extra hours', ExtraHoursRequest, pending, 'createdAt'],
    ['Mandatory course removals', MandatoryCourseRemovalRequest, pending, 'createdAt'],
    ['Graduation plans', GraduationPlan, buildPlanReviewFilter({ status: E.GRADUATION_PLAN_STATUS.SUBMITTED }), 'submittedAt'],
    ['Slot changes', SlotChangeRequest, { status: E.SLOT_CHANGE_STATUS.PENDING, student: { $in: advisingIds } }, 'createdAt'],
  ];
  const groups = await Promise.all(types.map(async ([label, Model, filter, dateField]) => {
    const [group] = await Model.aggregate([
      { $match: filter },
      { $sort: { [dateField]: 1, _id: 1 } },
      { $group: { _id: null, count: { $sum: 1 }, oldest: { $first: '$_id' }, since: { $first: `$${dateField}` } } },
    ]);
    if (!group) return { text: `${label}: 0` };
    const since = group.since ? ` from ${dateTime(group.since)}` : '';
    return { text: `${label}: ${group.count} · oldest ${group.oldest}${since}`, count: group.count };
  }));
  return groups.some(group => group.count)
    ? [{ id: day, text: ['Compass reviews waiting for a decision', ...groups.map(group => group.text)].join('\n') }]
    : [];
}

async function draftOfferings(now) {
  const term = await AcademicTerm.findOne({ termStart: { $gt: now } }).select('name termStart timezone')
    .sort({ termStart: 1, _id: 1 }).lean();
  if (!term || !dayBefore(term.termStart, now)) return [];
  const count = await CourseOffering.countDocuments({ term: term._id, status: E.PUBLICATION_STATUS.DRAFT });
  const zone = term.timezone || CAIRO;
  return count ? [{
    id: `${term._id}:${term.termStart.toISOString()}`,
    expiresAt: term.termStart,
    text: `${term.name} starts on ${dateTime(term.termStart, zone)} (${zone}). ${count} course offerings are still in draft.`,
  }] : [];
}

export function roleReminderEvents(option, user, now) {
  if (option === 'closingDeadlines' || option === 'unfinishedSchedules') return closingReminder(user, now, option);
  if (option === 'pendingSlotChanges') return slotChanges(user, now);
  if (option === 'pendingReviews') return reviews(user, now);
  return draftOfferings(now);
}

