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

async function recentNotifications(user) {
  const notifications = await Notification.find({ recipient: user._id })
    .sort({ createdAt: -1, _id: -1 }).limit(10).select('title message readAt createdAt -_id').lean();
  if (!notifications.length) return 'You don’t have any Compass notifications yet.';

  const lines = notifications.map(({ title, message, readAt, createdAt }, index) => {
    const preview = message?.replace(/\s+/g, ' ').trim();
    const detail = preview && preview !== title
      ? `\n${preview.length > 115 ? `${preview.slice(0, 114).toWellFormed().trimEnd()}…` : preview}` : '';
    return `${index + 1}. ${title} · ${readAt ? 'Read' : 'Unread'} · ${dateOnly(createdAt)}${detail}`;
  });
  return [`Your last ${notifications.length} Compass notification${notifications.length === 1 ? '' : 's'}:`, ...lines].join('\n\n');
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
    { kind: 'advising', label: 'Advising deadline', date: effectiveDeadline(term, E.TERM_DEADLINES.ADVISING), timed: true },
    { kind: 'swap', label: 'Schedule swap deadline', date: effectiveDeadline(term, E.TERM_DEADLINES.SWAP), timed: true },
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

async function upcomingAcademicDates(kind, now) {
  const events = (await academicEvents(now))
    .filter((event) => kind === 'all' || event.kind === kind || (kind === 'deadlines' && event.kind !== 'milestones')).slice(0, 10);
  if (!events.length) {
    const subject = { all: 'dates', deadlines: 'deadlines', milestones: 'milestones', advising: 'advising deadlines', swap: 'schedule swap deadlines', installment: 'installment due dates' }[kind];
    return `I don’t see any upcoming ${subject} in the Compass academic calendar.`;
  }
  return ['Coming up in the academic calendar:', ...events.map(({ label, when, term }) => `• ${label} · ${when}${term ? ` (${term})` : ''}`)].join('\n');
}

export async function briefingItems(user, now) {
  const [events, action] = await Promise.all([academicEvents(now), latestUnreadAction(user)]);
  const deadline = events.find((event) => event.kind !== 'milestones' && event.sortAt - now <= 7 * DAY);
  return [deadline && `${deadline.label} is coming up on ${deadline.when}.`, action && `Needs your attention: ${action}.`].filter(Boolean);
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

export async function recentChanges(user, connection, now) {
  const since = connection.changesCheckedAt ?? new Date(now.getTime() - 7 * DAY);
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
  const period = connection.changesCheckedAt ? 'since your last check' : 'in the past seven days';
  if (!events.length) return `I don’t see any timetable or request changes ${period}.`;
  return [`Here are the latest changes ${period}:`, ...events.map(({ at, text }) => `• ${dateOnly(at)} · ${text}`)].join('\n');
}

export function campusClock(now) {
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: CAMPUS_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(now);
  return `In Cairo, it is ${local}.`;
}

export const PROFILE_FIELDS = {
  name: { key: 'fullName', label: 'name', prefix: 'Your name is' },
  student_id: { key: 'studentId', label: 'student ID', prefix: 'Your student ID is' },
  email: { key: 'email', label: 'university email', prefix: 'Your university email is' },
  major: { key: 'major', label: 'major', prefix: 'Your major is' },
  faculty: { key: 'faculty', label: 'faculty', prefix: 'Your faculty is' },
  semester: { key: 'currentSemester', label: 'current semester', prefix: 'You’re in semester' },
  student_type: { key: 'studentType', label: 'student type', prefix: 'Your student type is' },
};

async function currentCourses(student) {
  const term = await activeTermFor(student).catch((error) => {
    if (error.status === 404) return null;
    throw error;
  });
  if (!term) return 'I don’t see a current semester in Compass.';

  const schedule = await Schedule.findOne({ student: student._id, term, ...studentScheduleVisibility(student) })
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .select('state items.course items.courseCode items.state')
    .populate('items.course', 'name').lean();
  if (!schedule) return 'Your course list isn’t available in Compass yet.';

  const courses = new Map();
  for (const item of schedule.items) {
    if (item.state !== E.SCHEDULE_ITEM_STATES.REVOKED && !courses.has(item.courseCode)) {
      courses.set(item.courseCode, item.course?.name);
    }
  }
  if (!courses.size) return 'There are no courses on your Compass schedule this semester.';
  const intro = schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW
    ? 'Your schedule for review lists:' : 'You’re taking:';
  return [intro, ...Array.from(courses, ([code, name]) => `• ${code}${name ? ` — ${name}` : ''}`)].join('\n');
}

function advisorContact(student) {
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) return 'Assigned advisors are available to advising students.';
  if (!student.assignedAdvisor) return 'Compass has not assigned you an advisor yet.';
  const { fullName, email } = student.assignedAdvisor;
  return `Your advisor is ${fullName}${email ? ` (${email})` : ''}.`;
}

async function studentProfile(user, field) {
  const summary = field === 'summary';
  const advisorOnly = field === 'advisor';
  const fields = summary ? Object.values(PROFILE_FIELDS) : advisorOnly ? [] : [PROFILE_FIELDS[field]];
  const projection = fields.map(({ key }) => key);
  const query = Student.findById(user._id);
  if (summary || advisorOnly) {
    projection.push('studentType', 'assignedAdvisor');
    query.populate({ path: 'assignedAdvisor', select: 'fullName email -_id', match: { role: E.ROLES.ADVISOR } });
  }
  const student = await query.select([...new Set(projection)].join(' ')).lean();
  if (!student) return 'Your Compass student profile is unavailable.';
  if (advisorOnly) return advisorContact(student);

  const lines = fields.map(({ key, label, prefix }) => student[key] == null
    ? `I don’t see your ${label} in Compass.` : `${prefix} ${student[key]}.`);
  if (!summary) return lines[0];
  if (student.studentType === E.STUDENT_TYPES.ADVISING) lines.push(advisorContact(student));
  return lines.join('\n');
}

const requestTypes = {
  swap: { label: 'swap', studentType: E.STUDENT_TYPES.NORMAL, model: SwapRequest, fields: 'status createdAt expiresAt' },
  slot_change: { label: 'slot-change', studentType: E.STUDENT_TYPES.ADVISING, model: SlotChangeRequest, fields: 'status createdAt' },
  exit_exam: { label: 'exit-exam', studentType: E.STUDENT_TYPES.ADVISING, model: ExitExamRequest, fields: 'decision.status createdAt' },
};

async function latestRequest(user, type, now) {
  const request = requestTypes[type];
  if (user.studentType !== request.studentType) return `The ${request.label} request lookup is unavailable for your student type.`;

  const scope = type === 'swap'
    ? { $or: [{ requester: user._id }, { completedBy: user._id }] }
    : { student: user._id };
  const latest = await request.model.findOne(scope).sort({ createdAt: -1, _id: -1 }).select(request.fields).lean();
  if (!latest) return `You have no ${request.label} requests.`;
  let status = latest.status ?? latest.decision?.status ?? E.DECISION_STATUS.PENDING;
  if (type === 'swap' && status === E.SWAP_STATUS.OPEN && latest.expiresAt && latest.expiresAt <= now) {
    // Match the portal's effective status without updating a record during a chat lookup.
    status = E.SWAP_STATUS.EXPIRED;
  }
  return `Your latest ${request.label} request, created ${dateOnly(latest.createdAt)}, is ${status}.`;
}

async function advisorSummary(user) {
  const studentIds = await Student.distinct('_id', {
    ...slotChangeStudentScope(user), accountStatus: E.ACCOUNT_STATUS.ACTIVE,
  });
  const pending = await SlotChangeRequest.countDocuments({
    student: { $in: studentIds }, status: E.SLOT_CHANGE_STATUS.PENDING,
  });
  return `Active advising students currently assigned to you: ${studentIds.length}. Pending slot-change requests for those students: ${pending}.`;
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
  const lines = await Promise.all(coordinatorQueues(term).map(async ({ model, filter, label }) => `${label}: ${await model.countDocuments(filter)}`));
  return [`Requests awaiting review for ${term.name}:`, ...lines].join('\n');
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
    if (!term) return 'Compass has no current academic term configured.';
    items = user.role === E.ROLES.ADMINISTRATOR
      ? await oldestWork({ model: CourseOffering, filter: { term: term._id, status: E.PUBLICATION_STATUS.DRAFT },
        label: 'Draft offering', path: (id) => `/admin/offerings/${id}` })
      : (await Promise.all(coordinatorQueues(term).map(oldestWork))).flat().sort((a, b) => a.at - b.at).slice(0, 3);
  }
  if (!items.length) return 'Nothing is waiting for you in this queue.';
  return ['Here’s what’s been waiting longest:', ...items.map(({ at, label, course, path }) => (
    `${label}${course ? ` · ${course}` : ''}${at ? ` · ${dateOnly(at)}` : ''}\n${portalLink(path)}`
  ))].join('\n\n');
}

async function accountCounts() {
  const counts = await User.aggregate([{ $group: { _id: { role: '$role', status: '$accountStatus' }, count: { $sum: 1 } } }]);
  const byRole = E.values(E.ROLES).map((role) => {
    const count = (status) => counts.find((row) => row._id.role === role && row._id.status === status)?.count ?? 0;
    return `${role}: ${count(E.ACCOUNT_STATUS.ACTIVE)} active, ${count(E.ACCOUNT_STATUS.INACTIVE)} inactive`;
  });
  return ['Compass account counts:', ...byRole].join('\n');
}

export async function lookupCompassSummary(name, args, user, now) {
  if (name === 'get_current_courses') return currentCourses(user);
  if (name === 'get_staff_attention') return staffAttention(user);
  if (name === 'get_my_profile') return studentProfile(user, args.field);
  if (name === 'get_my_advisor') return studentProfile(user, 'advisor');
  if (name === 'get_recent_notifications') return recentNotifications(user);
  if (name === 'get_upcoming_academic_dates') return upcomingAcademicDates(args.kind, now);
  if (name === 'get_unread_count') {
    const count = await Notification.countDocuments({ recipient: user._id, readAt: null });
    return `You have ${count} unread Compass notification${count === 1 ? '' : 's'}.`;
  }
  if (name === 'get_latest_request') return latestRequest(user, args.type, now);
  if (name === 'get_advisor_summary') return advisorSummary(user);
  if (name === 'get_account_counts') return accountCounts();

  const term = await getCurrentTerm({ required: false });
  if (!term) return 'Compass has no current academic term configured.';
  if (name === 'get_coordinator_queue') return coordinatorSummary(term);
  if (name === 'get_offering_counts') {
    const statuses = E.values(E.PUBLICATION_STATUS);
    const counts = await Promise.all(statuses.map((status) => CourseOffering.countDocuments({ term: term._id, status })));
    return [`Course offerings for ${term.name}:`, ...statuses.map((status, index) => `${status}: ${counts[index]}`)].join('\n');
  }
  const zone = term.timezone || CAMPUS_ZONE;
  return `${term.name} runs from ${dateOnly(term.termStart, zone)} to ${dateOnly(term.termEnd, zone)}. Teaching runs from ${dateOnly(term.teachingStart, zone)} to ${dateOnly(term.teachingEnd, zone)}.`;
}
