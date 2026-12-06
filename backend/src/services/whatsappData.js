import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseOffering, ExitExamRequest, ExtraHoursRequest, GraduationPlan, MandatoryCourseRemovalRequest,
  Notification, Schedule, ScheduleActivity, Section, SlotChangeRequest, Student, SwapRequest, User,
} from '../models/index.js';
import { latestUnreadAction } from '../controllers/notificationController.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';
import { ymdIn, zonedToUtc } from './calendarService.js';
import { slotChangeStudentScope } from './slotChangeRequestReviewService.js';
import { activeTermFor } from './scheduleService.js';
import { studentScheduleVisibility } from './studentScheduleVisibility.js';
import { getCurrentTerm } from './termService.js';

export const CAMPUS_ZONE = 'Africa/Cairo';
const dateOnly = (date, timeZone = CAMPUS_ZONE) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone,
}).format(date);

const DAY = 24 * 60 * 60 * 1000;
const notificationTypes = E.NOTIFICATION_TYPES;
export const DECISION_NOTICES = [
  notificationTypes.SLOT_CHANGE_DECIDED, notificationTypes.EXIT_EXAM_DECIDED,
  notificationTypes.GRADUATION_PLAN_DECIDED, notificationTypes.MANDATORY_REMOVAL_DECIDED,
  notificationTypes.EXTRA_HOURS_DECIDED, notificationTypes.SWAP_COMPLETED,
];

export async function recentNotifications(user, { period, status = period === 'today' ? 'all' : 'unread', latest = false, titlesOnly = false } = {}, now = new Date()) {
  const filter = { recipient: user._id };
  if (period === 'today') filter.createdAt = { $gte: zonedToUtc(ymdIn(now, CAMPUS_ZONE), '00:00:00', CAMPUS_ZONE), $lte: now };
  if (status === 'unread') filter.readAt = null;
  if (status === 'read') filter.readAt = { $type: 'date' };
  const notifications = await Notification.find(filter)
    .sort({ createdAt: -1, _id: -1 }).limit(latest ? 1 : 10)
    .select(titlesOnly ? 'title createdAt -_id' : 'title message createdAt readAt -_id').lean();
  return { status, ...(period === 'today' && { period }), notifications: notifications.map(({ title, message, readAt, createdAt }) => ({
    title: title?.slice(0, 150).toWellFormed(), date: dateOnly(createdAt),
    ...(titlesOnly ? {} : { read: Boolean(readAt), preview: message?.slice(0, 240).toWellFormed() }),
  })) };
}

function termEvents(term, now) {
  const zone = term.timezone || CAMPUS_ZONE;
  const today = ymdIn(now, zone);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeStyle: 'short' });
  const candidates = [
    { kind: 'milestones', label: 'Term starts', date: term.termStart },
    { kind: 'milestones', label: 'Teaching starts', date: term.teachingStart },
    { kind: 'milestones', label: 'Teaching ends', date: term.teachingEnd },
    { kind: 'milestones', label: 'Term ends', date: term.termEnd },
    { kind: 'installment', label: term.installment?.label || 'Installment due', date: term.installment?.dueDate },
    { kind: 'advising', label: 'Advising and slot-change request deadline', date: effectiveDeadline(term, E.TERM_DEADLINES.ADVISING), timed: true },
    { kind: 'swap', label: 'Schedule swap (switch) deadline', date: effectiveDeadline(term, E.TERM_DEADLINES.SWAP), timed: true },
  ];
  return candidates.flatMap(({ kind, label, date, timed }) => {
    if (!date) return [];
    if (timed) {
      if (date < now) return [];
      return [{ kind, label, sortAt: date, when: `${dateOnly(date, zone)} at ${clock.format(date)} ${zone === CAMPUS_ZONE ? 'Cairo time' : `(${zone})`}`, term: term.name }];
    }
    // The term calendar stores whole days as midnight UTC, even in a western timezone.
    const day = date.toISOString().slice(0, 10);
    if (day < today) return [];
    return [{ kind, label, sortAt: zonedToUtc(day, '00:00:00', zone), when: dateOnly(date, 'UTC'), term: term.name }];
  });
}

async function academicEvents(now) {
  // Start a day early so the database scan includes terms in every campus timezone.
  const earliestDay = new Date(Date.parse(`${ymdIn(now, 'UTC')}T00:00:00Z`) - DAY);
  const terms = await AcademicTerm.find({
    $or: [{ termEnd: { $gte: earliestDay } }, { 'installment.dueDate': { $gte: earliestDay } }],
  }).select('name timezone termStart termEnd teachingStart teachingEnd advisingDeadline swapDeadline installment -_id').lean();
  return terms.flatMap((term) => termEvents(term, now)).sort((a, b) => a.sortAt - b.sortAt);
}

async function upcomingAcademicDates({ kind = 'all', horizon = 'upcoming' }, now) {
  const events = (await academicEvents(now)).filter((event) => {
    if (horizon === 'near' && Number(event.sortAt) - Number(now) > 7 * DAY) return false;
    return kind === 'all' || event.kind === kind || (kind === 'deadlines' && event.kind !== 'milestones')
      || (kind === 'request_closing' && ['advising', 'swap'].includes(event.kind));
  }).slice(0, 10);
  return { kind, ...(horizon === 'near' && { daysAhead: 7 }), events: events.map(({ label, when, term }) => ({ label, when, term })) };
}

export async function briefingItems(user, now) {
  const [events, action] = await Promise.all([academicEvents(now), latestUnreadAction(user)]);
  const deadline = events.find((event) => event.kind !== 'milestones' && event.sortAt - now <= 7 * DAY);
  return { deadline: deadline ? { label: deadline.label, when: deadline.when } : null, action };
}

async function changedClassMeetings(user, interval) {
  const term = await activeTermFor(user).catch((error) => {
    if (error.status === 404) return null;
    throw error;
  });
  if (!term) return [];
  const schedule = await Schedule.findOne({ student: user._id, term, state: E.SCHEDULE_STATES.PROCESSED })
    .sort({ processedAt: -1, updatedAt: -1 }).select('items.courseCode items.state items.sections').lean();
  const courses = new Map();
  for (const item of schedule?.items ?? []) {
    if (item.state === E.SCHEDULE_ITEM_STATES.REVOKED) continue;
    for (const type of E.values(E.COMPONENT_TYPES)) {
      if (item.sections?.[type]) courses.set(String(item.sections[type]), `${item.courseCode} ${type}`);
    }
  }
  if (!courses.size) return [];
  const sections = await Section.find({ term, _id: { $in: [...courses.keys()] }, meetingChanges: { $elemMatch: { at: interval } } })
    .select('meetingChanges').lean();
  return sections.flatMap(({ _id, meetingChanges }) => meetingChanges
    .filter(({ at }) => at > interval.$gt && at <= interval.$lte)
    .map(({ at, from, to }) => ({ at, text: `${courses.get(String(_id))} moved from ${from.join(', ')} to ${to.join(', ')}.` })));
}

export async function recentChanges(user, now) {
  const since = new Date(now.getTime() - 7 * DAY);
  const interval = { $gt: since, $lte: now };
  const isStudent = user.role === E.ROLES.STUDENT;
  const [notices, moves, editedMeetings] = await Promise.all([
    Notification.find({ recipient: user._id, createdAt: interval, type: { $in: [
      ...DECISION_NOTICES, notificationTypes.SCHEDULE_PROCESSED, notificationTypes.SCHEDULE_REOPENED,
      notificationTypes.SCHEDULE_READY_FOR_REVIEW, notificationTypes.ADVISOR_ASSIGNED_STUDENT,
    ] } }).sort({ createdAt: -1, _id: -1 }).limit(6).select('title createdAt entity').lean(),
    isStudent ? ScheduleActivity.find({ student: user._id, at: interval, action: E.SCHEDULE_ACTIVITY_ACTIONS.SLOT_CHANGE_APPLIED })
      .sort({ at: -1, _id: -1 }).limit(6).select('at details.from details.to details.fromMeetings details.toMeetings details.courseCode details.slotChangeRequest').lean() : [],
    isStudent ? changedClassMeetings(user, interval) : [],
  ]);
  const handled = new Set(moves.map(({ details }) => String(details?.slotChangeRequest ?? '')));
  const events = [
    ...editedMeetings,
    ...notices.filter(({ entity }) => !entity?.id || !handled.has(String(entity.id)))
      .map(({ title, createdAt }) => ({ at: createdAt, text: title })),
    ...moves.map(({ at, details }) => ({ at, text: details?.from && details?.to
      ? `${details.courseCode || 'Your class'} moved from ${details.fromMeetings?.join(', ') || details.from} to ${details.toMeetings?.join(', ') || details.to}.`
      : 'A slot change was applied to your timetable.' })),
  ].sort((a, b) => b.at - a.at).slice(0, 5);
  return { since, events };
}

export const PROFILE_FIELDS = {
  name: 'fullName', email: 'email', role: 'role', account_status: 'accountStatus',
  student_id: 'studentId', major: 'major', faculty: 'faculty', semester: 'currentSemester',
  student_type: 'studentType', enrollment_status: 'enrollmentStatus',
  title: 'title', department: 'department',
};

const sharedProfileFields = ['name', 'email', 'role', 'account_status'];
const studentProfileFields = ['student_id', 'major', 'faculty', 'semester', 'student_type', 'enrollment_status'];

async function currentCourses(student) {
  const term = await activeTermFor(student).catch((error) => {
    if (error.status === 404) return null;
    throw error;
  });
  if (!term) return { status: 'no_active_term' };

  const schedule = await Schedule.findOne({ student: student._id, term, ...studentScheduleVisibility(student) })
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .select('state items.course items.courseCode items.state')
    .populate('items.course', 'name').lean();
  if (!schedule) return { status: 'no_visible_schedule' };

  const courses = new Map();
  for (const item of schedule.items) {
    if (item.state !== E.SCHEDULE_ITEM_STATES.REVOKED && !courses.has(item.courseCode)) {
      courses.set(item.courseCode, item.course?.name);
    }
  }
  return { scheduleStatus: schedule.state, courses: Array.from(courses, ([code, name]) => ({ code, name })) };
}

async function advisorContact(user) {
  if (user.studentType !== E.STUDENT_TYPES.ADVISING) return { status: 'not_advising_student' };
  const student = await Student.findById(user._id).select('assignedAdvisor')
    .populate({ path: 'assignedAdvisor', select: 'fullName email -_id', match: { role: E.ROLES.ADVISOR } }).lean();
  if (!student?.assignedAdvisor) return { status: 'no_assigned_advisor' };
  const { fullName, email } = student.assignedAdvisor;
  return { name: fullName, email };
}

async function readProfile(user, requested) {
  const isStudent = user.role === E.ROLES.STUDENT;
  const allowed = [...sharedProfileFields, ...(isStudent ? studentProfileFields : ['title', 'department'])];
  const all = requested.length === 1 && requested[0] === 'all';
  const fields = all ? allowed : allowed.filter((field) => requested.includes(field));
  if (!fields.length) return { status: 'profile_fields_unavailable' };
  const profile = await (isStudent ? Student : User).findById(user._id)
    .select(fields.map((field) => PROFILE_FIELDS[field]).join(' ')).lean();
  if (!profile) return { status: 'profile_unavailable' };
  const result = Object.fromEntries(fields.map((field) => [field, profile[PROFILE_FIELDS[field]] ?? null]));
  if (all && isStudent) result.advisor = await advisorContact(user);
  return result;
}

const requestTypes = {
  swap: { studentType: E.STUDENT_TYPES.NORMAL, model: SwapRequest, fields: 'status createdAt expiresAt completedAt' },
  slot_change: { studentType: E.STUDENT_TYPES.ADVISING, model: SlotChangeRequest, fields: 'status createdAt reviewedAt courseCode' },
  exit_exam: { studentType: E.STUDENT_TYPES.ADVISING, model: ExitExamRequest, fields: 'decision.status decision.decidedAt createdAt courseCode' },
  extra_hours: { studentType: E.STUDENT_TYPES.ADVISING, model: ExtraHoursRequest,
    fields: 'decision.status decision.decidedAt createdAt', filter: { 'decision.status': E.DECISION_STATUS.APPROVED } },
  graduation_plan: { studentType: E.STUDENT_TYPES.ADVISING, model: GraduationPlan,
    fields: 'status decision.decidedAt createdAt', filter: { status: E.GRADUATION_PLAN_STATUS.ACCEPTED } },
};

const publishedDecisions = {
  extra_hours: notificationTypes.EXTRA_HOURS_DECIDED,
  mandatory_removal: notificationTypes.MANDATORY_REMOVAL_DECIDED,
  graduation_plan: notificationTypes.GRADUATION_PLAN_DECIDED,
};

async function requestRecords(user, type, now, limit) {
  const request = requestTypes[type];
  if (!request || user.studentType !== request.studentType) return [];

  const scope = type === 'swap'
    ? { $or: [{ requester: user._id }, { completedBy: user._id }] }
    : { student: user._id, ...request.filter };
  const records = await request.model.find(scope).sort({ createdAt: -1, _id: -1 }).limit(limit).select(request.fields).lean();
  return records.map((record) => {
    let status = record.status ?? record.decision?.status ?? E.DECISION_STATUS.PENDING;
    if (type === 'swap' && status === E.SWAP_STATUS.OPEN && record.expiresAt && record.expiresAt <= now) status = E.SWAP_STATUS.EXPIRED;
    return { id: String(record._id), type, status, course: record.courseCode, createdAt: record.createdAt,
      decidedAt: record.decision?.decidedAt ?? record.reviewedAt ?? record.completedAt };
  });
}

async function myRequests(user, { type = 'all', latest = false }, now) {
  const limit = latest ? 1 : 10;
  const types = type === 'all' ? [...new Set([...Object.keys(requestTypes), ...Object.keys(publishedDecisions)])] : [type];
  const noticeTypes = types.map((kind) => publishedDecisions[kind]).filter(Boolean);
  const [groups, notices] = await Promise.all([
    Promise.all(types.map((kind) => requestRecords(user, kind, now, limit))),
    noticeTypes.length ? Notification.find({ recipient: user._id, type: { $in: noticeTypes } })
      .sort({ createdAt: -1, _id: -1 }).limit(10).select('title type entity.id createdAt').lean() : [],
  ]);
  const records = groups.flat();
  const known = new Set(records.map(({ id }) => id));
  const decisions = notices.filter(({ entity }) => !known.has(String(entity?.id))).map(({ title, type: noticeType, createdAt }) => ({
    type: types.find((kind) => publishedDecisions[kind] === noticeType), publishedDecision: title, createdAt,
  }));
  const requests = [...records, ...decisions].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
    .map(({ id, ...record }) => record);
  return { requests };
}

async function advisorSummary(user) {
  const studentIds = await Student.distinct('_id', {
    ...slotChangeStudentScope(user), accountStatus: E.ACCOUNT_STATUS.ACTIVE,
  });
  const pending = await SlotChangeRequest.countDocuments({
    student: { $in: studentIds }, status: E.SLOT_CHANGE_STATUS.PENDING,
  });
  return { activeAssignedStudents: studentIds.length, pendingSlotChanges: pending };
}

function coordinatorQueues(term) {
  const termScope = { term: term._id };
  const pendingDecision = { 'decision.status': E.DECISION_STATUS.PENDING };
  const zone = term.timezone || CAMPUS_ZONE;
  const termDates = {
    $gte: zonedToUtc(ymdIn(term.termStart, zone), '00:00:00', zone),
    $lte: zonedToUtc(ymdIn(term.termEnd, zone), '23:59:59.999', zone),
  };
  // Exit exams and graduation plans have no submission-term foreign key.
  return [
    { model: SlotChangeRequest, filter: { ...termScope, status: E.SLOT_CHANGE_STATUS.PENDING }, label: 'Slot changes (advisor or coordinator)', path: (id) => `/slot-change-requests/${id}` },
    { model: MandatoryCourseRemovalRequest, filter: { ...termScope, ...pendingDecision }, label: 'Mandatory course removals', path: (id) => `/coordinator/mandatory-removal-requests/${id}` },
    { model: ExtraHoursRequest, filter: { ...termScope, ...pendingDecision }, label: 'Extra-hours requests', path: (id) => `/extra-hours/${id}` },
    { model: ExitExamRequest, filter: { createdAt: termDates, ...pendingDecision }, label: 'Exit-exam requests', path: (id) => `/coordinator/exit-exams/${id}` },
    { model: GraduationPlan, filter: { submittedAt: termDates, status: E.GRADUATION_PLAN_STATUS.SUBMITTED }, label: 'Graduation plans', path: (id) => `/coordinator/graduation-plans/${id}`, dateField: 'submittedAt' },
  ];
}

async function coordinatorSummary(term) {
  const queues = await Promise.all(coordinatorQueues(term).map(async ({ model, filter, label }) => ({ label, pending: await model.countDocuments(filter) })));
  return { term: term.name, queues };
}

async function oldestWork({ model, filter, label, path, dateField = 'createdAt' }) {
  const records = await model.find(filter).sort({ [dateField]: 1, _id: 1 }).limit(3).select(`courseCode ${dateField}`).lean();
  return records.map((record) => ({ at: record[dateField], label, course: record.courseCode, path: path(record._id) }));
}

function portalLink(path) {
  try {
    return new URL(path, process.env.WHATSAPP_PORTAL_URL || process.env.CLIENT_URL || 'http://localhost:5173').href;
  } catch {
    return path;
  }
}

async function staffAttention(user) {
  let items;
  if (user.role === E.ROLES.ADVISOR) {
    const students = await Student.distinct('_id', { ...slotChangeStudentScope(user), accountStatus: E.ACCOUNT_STATUS.ACTIVE });
    items = await oldestWork({ model: SlotChangeRequest, filter: { student: { $in: students }, status: E.SLOT_CHANGE_STATUS.PENDING },
      label: 'Slot change', path: (id) => `/slot-change-requests/${id}` });
  } else {
    const term = await getCurrentTerm({ required: false });
    if (!term) return { status: 'no_active_term' };
    items = user.role === E.ROLES.ADMINISTRATOR
      ? await oldestWork({ model: CourseOffering, filter: { term: term._id, status: E.PUBLICATION_STATUS.DRAFT },
        label: 'Draft offering', path: (id) => `/admin/offerings/${id}` })
      : (await Promise.all(coordinatorQueues(term).map(oldestWork))).flat().sort((a, b) => a.at - b.at).slice(0, 3);
  }
  return { priorities: items.map(({ at, label, course, path }) => ({ at: at && dateOnly(at), label, course, url: portalLink(path) })) };
}

async function accountCounts() {
  const counts = await User.aggregate([{ $group: { _id: { role: '$role', status: '$accountStatus' }, count: { $sum: 1 } } }]);
  const accounts = E.values(E.ROLES).map((role) => {
    const count = (status) => counts.find((row) => row._id.role === role && row._id.status === status)?.count ?? 0;
    return { role, active: count(E.ACCOUNT_STATUS.ACTIVE), inactive: count(E.ACCOUNT_STATUS.INACTIVE) };
  });
  return { accounts };
}

export async function lookupCompassSummary(name, args, user, now) {
  if (name === 'get_current_courses') return currentCourses(user);
  if (name === 'get_staff_attention') return staffAttention(user);
  if (name === 'get_my_profile') return readProfile(user, args.fields);
  if (name === 'get_my_advisor') return advisorContact(user);
  if (name === 'get_notifications') return recentNotifications(user, args, now);
  if (name === 'get_academic_dates') return upcomingAcademicDates(args, now);
  if (name === 'get_unread_count') {
    const count = await Notification.countDocuments({ recipient: user._id, readAt: null });
    return { unreadCount: count };
  }
  if (name === 'get_my_requests') return myRequests(user, args, now);
  if (name === 'get_advisor_summary') return advisorSummary(user);
  if (name === 'get_account_counts') return accountCounts();

  const term = await getCurrentTerm({ required: false });
  if (!term) return { status: 'no_active_term' };
  if (name === 'get_coordinator_queue') return coordinatorSummary(term);
  if (name === 'get_offering_counts') {
    const statuses = E.values(E.PUBLICATION_STATUS);
    const counts = await Promise.all(statuses.map((status) => CourseOffering.countDocuments({ term: term._id, status })));
    return { term: term.name, counts: Object.fromEntries(statuses.map((status, index) => [status, counts[index]])) };
  }
  const zone = term.timezone || CAMPUS_ZONE;
  return { term: term.name, start: dateOnly(term.termStart, zone), end: dateOnly(term.termEnd, zone),
    teachingStart: dateOnly(term.teachingStart, zone), teachingEnd: dateOnly(term.teachingEnd, zone) };
}
