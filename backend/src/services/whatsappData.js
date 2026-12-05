import * as E from '../constants/index.js';
import {
  CourseOffering, ExitExamRequest, ExtraHoursRequest, GraduationPlan, MandatoryCourseRemovalRequest,
  Notification, SlotChangeRequest, Student, SwapRequest, User,
} from '../models/index.js';
import { ymdIn, zonedToUtc } from './calendarService.js';
import { slotChangeStudentScope } from './slotChangeRequestReviewService.js';
import { getCurrentTerm } from './termService.js';

export const CAMPUS_ZONE = 'Africa/Cairo';
const dateOnly = (date, timeZone = CAMPUS_ZONE) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone,
}).format(date);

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

async function coordinatorSummary(term) {
  const termScope = { term: term._id };
  const pendingDecision = { 'decision.status': E.DECISION_STATUS.PENDING };
  const zone = term.timezone || CAMPUS_ZONE;
  const termDates = {
    $gte: zonedToUtc(ymdIn(term.termStart, zone), '00:00:00', zone),
    $lte: zonedToUtc(ymdIn(term.termEnd, zone), '23:59:59.999', zone),
  };
  // Exit exams and graduation plans have no submission-term foreign key.
  const counts = await Promise.all([
    SlotChangeRequest.countDocuments({ ...termScope, status: E.SLOT_CHANGE_STATUS.PENDING }),
    MandatoryCourseRemovalRequest.countDocuments({ ...termScope, ...pendingDecision }),
    ExtraHoursRequest.countDocuments({ ...termScope, ...pendingDecision }),
    ExitExamRequest.countDocuments({ createdAt: termDates, ...pendingDecision }),
    GraduationPlan.countDocuments({ submittedAt: termDates, status: E.GRADUATION_PLAN_STATUS.SUBMITTED }),
  ]);
  const labels = ['Slot changes (advisor or coordinator)', 'Mandatory course removals', 'Extra-hours requests', 'Exit-exam requests', 'Graduation plans'];
  return [`Requests awaiting review for ${term.name}:`, ...labels.map((label, index) => `${label}: ${counts[index]}`)].join('\n');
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
  if (name === 'get_my_profile') return studentProfile(user, args.field);
  if (name === 'get_my_advisor') return studentProfile(user, 'advisor');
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
