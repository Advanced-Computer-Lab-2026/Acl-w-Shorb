import Notification from '../models/Notification.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import GraduationPlan from '../models/GraduationPlan.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';
import { Student, Staff } from '../models/User.js';
import * as E from '../constants/index.js';

// One policy table for delivery, recipients and presentation. Call only from trusted workflows.
const student = (title, label, link, studentType = E.STUDENT_TYPES.ADVISING) => ({ title, label, link, audience: 'student', studentType });
const staff = (title, label, link, audience = 'coordinators') => ({ title, label, link, audience, studentType: E.STUDENT_TYPES.ADVISING });
const requestInfoLink = (c) => {
  const id = c.extraHoursRequestId || (c.entity.kind === 'ExtraHoursRequest' ? c.entity.id : null);
  return id ? `/extra-hours/${id}` : null;
};
const financialRequestEvents = ['payment_succeeded', 'payment_failed', 'deferred_charge_created', 'deferred_charge_cancelled'];
export const notificationPolicies = Object.freeze({
  swap_opened: student('Your swap request is open', 'View swap request', () => '/student/swaps?tab=mine', E.STUDENT_TYPES.NORMAL),
  swap_completed: student('Your schedule swap is complete', 'View schedule', () => '/student/schedule', E.STUDENT_TYPES.NORMAL),
  schedule_ready_for_review: student('Your schedule is ready for review', 'Review schedule', () => '/student/schedule'),
  schedule_processed: student('Your schedule has been processed', 'View schedule', () => '/student/schedule', null),
  schedule_reopened: student('Your schedule has been reopened', null, () => null),
  slot_change_decided: student('Your slot-change request was decided', 'View slot-change history', () => '/student/slot-changes/new?tab=history'),
  extra_hours_decided: student('Your extra-hours request was decided', 'View extra-hours request', requestInfoLink),
  payment_succeeded: student('Your payment succeeded', 'View extra-hours request', requestInfoLink),
  payment_failed: student('Your payment did not complete', 'View extra-hours request', requestInfoLink),
  deferred_charge_created: student('Your deferred charge was confirmed', 'View extra-hours request', requestInfoLink),
  deferred_charge_cancelled: student('Your deferred charge was cancelled', 'View extra-hours request', requestInfoLink),
  refund_issued: student('Your refund was issued', 'View transactions', () => '/student/transaction-history'),
  graduation_plan_decided: student('Your graduation plan was decided', 'View graduation plan', (c) => c.decision === E.DECISION_STATUS.APPROVED ? '/student/graduation-plan' : null),
  exit_exam_decided: student('Your exit-exam request was decided', 'View exit-exam requests', () => '/student/exit-exams'),
  advisor_assigned_student: staff('An advising student was assigned to you', 'View student', (c) => `/students/${c.studentId}`, 'assigned'),
  slot_change_submitted: staff('Slot-change request needs review', 'Review request', (c) => `/slot-change-requests/${c.entity.id}`, 'advisor'),
  slot_change_withdrawn: staff('Slot-change request was withdrawn', 'View request', (c) => `/slot-change-requests/${c.entity.id}`, 'advisor'),
  graduation_plan_submitted: staff('Graduation plan needs review', 'Review graduation plan', (c) => `/coordinator/graduation-plans/${c.entity.id}`),
  exit_exam_requested: staff('Exit-exam request needs review', 'Review request', (c) => `/coordinator/exit-exams/${c.entity.id}`),
  mandatory_removal_requested: staff('Mandatory-course removal needs review', 'Review request', (c) => `/coordinator/mandatory-removal-requests/${c.entity.id}`),
  extra_hours_requested: staff('Extra-hours request needs review', 'Review request', (c) => `/extra-hours/${c.entity.id}`),
  financial_reversal_requested: staff('Financial reversal needs review', 'View financial record', (c) => `/financial-records/${c.entity.id}`),
  // Advising Desk
  appointment_booked: student('Appointment booked', 'View appointment', (c) => `/student/appointments/${c.entity.id}`),
  appointment_reminder: student('Appointment reminder', 'View appointment', (c) => `/student/appointments/${c.entity.id}`),
  appointment_cancelled: student('Appointment cancelled', 'View appointments', () => '/student/appointments'),
  appointment_no_show: student('Marked as no-show', 'View appointments', () => '/student/appointments'),
  now_serving: student('Your turn!', 'View appointment', (c) => `/student/appointments/${c.entity.id}`),
});

// Resolve legacy destinations and omit links to drafts the recipient cannot open.
export async function resolveNotificationLinks(notifications, { user, activeTermId, accessibleSlotChangeIds } = {}) {
  const financialIds = notifications.filter((n) => financialRequestEvents.includes(n.type) && n.entity?.kind === 'FinancialRecord').map((n) => n.entity.id);
  const records = financialIds.length ? await FinancialRecord.find({ _id: { $in: financialIds } }).select('extraHoursRequest').lean() : [];
  const requestFor = new Map(records.map((record) => [String(record._id), record.extraHoursRequest]));
  const decisionIds = notifications.filter((n) => n.type === 'extra_hours_decided' && n.entity?.kind === 'ExtraHoursRequest').map((n) => n.entity.id);
  const requests = decisionIds.length ? await ExtraHoursRequest.find({ _id: { $in: decisionIds } }).select('_id').lean() : [];
  const byId = new Map(requests.map((request) => [String(request._id), request]));
  const scheduleNotice = (n) => n.link && n.entity?.kind === 'Schedule'
    && ['schedule_ready_for_review', 'schedule_processed'].includes(n.type);
  const planSubmission = (n) => n.link && n.entity?.kind === 'GraduationPlan' && n.type === 'graduation_plan_submitted';
  const swapOpened = (n) => n.type === E.NOTIFICATION_TYPES.SWAP_OPENED;
  const scheduleIds = notifications.filter(scheduleNotice).map((n) => n.entity.id);
  const planIds = notifications.filter(planSubmission).map((n) => n.entity.id);
  const swapIds = notifications.filter((n) => swapOpened(n) && n.link && n.entity?.kind === 'SwapRequest' && n.entity.id)
    .map((n) => n.entity.id);
  const [schedules, plans, openSwaps] = await Promise.all([
    scheduleIds.length && activeTermId !== null ? Schedule.find({ _id: { $in: scheduleIds },
      state: { $in: [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED] },
      'items.0': { $exists: true },
      ...(activeTermId ? { term: activeTermId } : {}),
    }).select('_id').lean() : [],
    planIds.length ? GraduationPlan.find({ _id: { $in: planIds },
      status: { $in: [E.GRADUATION_PLAN_STATUS.SUBMITTED, E.GRADUATION_PLAN_STATUS.ACCEPTED] },
    }).select('_id').lean() : [],
    swapIds.length && user?._id ? SwapRequest.find({
      _id: { $in: swapIds },
      requester: user._id,
      status: E.SWAP_STATUS.OPEN,
      expiresAt: { $gt: new Date() },
    }).select('_id').lean() : [],
  ]);
  const visibleScheduleIds = new Set(schedules.map((schedule) => String(schedule._id)));
  const visiblePlanIds = new Set(plans.map((plan) => String(plan._id)));
  const openSwapIds = new Set(openSwaps.map((request) => String(request._id)));
  return notifications.map((notification) => {
    const { type, entity, link } = notification;
    if (type === 'schedule_reopened'
      || (accessibleSlotChangeIds && entity?.id && ['slot_change_submitted', 'slot_change_withdrawn'].includes(type)
        && !accessibleSlotChangeIds.has(String(entity.id)))
      || (type === 'extra_hours_decided' && user?.role === E.ROLES.ADVISOR && !user.advising?.isMember)
      || (scheduleNotice(notification) && !visibleScheduleIds.has(String(entity.id)))
      || (planSubmission(notification) && !visiblePlanIds.has(String(entity.id)))) {
      return { ...notification, link: null };
    }
    if (swapOpened(notification)) {
      const visible = link && entity?.kind === 'SwapRequest' && openSwapIds.has(String(entity.id));
      return { ...notification, link: visible ? notificationPolicies[type].link(notification) : null };
    }
    if (link && (type === 'slot_change_decided' || (type === 'exit_exam_requested' && entity?.kind === 'ExitExamRequest'))) {
      return { ...notification, link: notificationPolicies[type].link(notification) };
    }
    if (notification.type === 'extra_hours_decided' && notification.entity?.kind === 'ExtraHoursRequest') {
      const request = byId.get(String(notification.entity.id));
      return { ...notification, link: request ? `/extra-hours/${request._id}` : null };
    }
    if (financialRequestEvents.includes(notification.type) && notification.entity?.kind === 'FinancialRecord') {
      return { ...notification, link: requestInfoLink({ entity: notification.entity, extraHoursRequestId: requestFor.get(String(notification.entity.id)) }) };
    }
    return notification;
  });
}

export function notificationPresentation(type) {
  const policy = notificationPolicies[type];
  return { actionLabel: type === 'advising_deadline_reminder' ? 'Review open schedules' : type === 'probation_warning' ? 'View academic history' : policy?.label || 'View details', tone: ['probation_warning', 'advising_deadline_reminder'].includes(type)
    ? 'warning' : type === 'payment_failed' ? 'error' : 'info' };
}

export async function createNotification(data, { session = null } = {}) {
  if (!data.dedupeKey) throw new Error('A notification occurrence key is required');
  // The unique index protects concurrent job runs. $setOnInsert preserves read/delivery state.
  try {
    return await Notification.updateOne({ dedupeKey: data.dedupeKey }, { $setOnInsert: data }, { upsert: true, session, runValidators: true });
  } catch (error) {
    // Concurrent job upserts can race the unique index. Transactions must retry as a whole.
    if (!session && error.code === 11000 && error.keyPattern?.dedupeKey) return;
    throw error;
  }
}

export async function notify(type, context, { session = null } = {}) {
  const policy = notificationPolicies[type];
  if (!policy) throw new Error(`Unknown notification event: ${type}`);
  const owner = await Student.findById(context.studentId?._id || context.studentId).session(session).lean();
  if (!owner || owner.accountStatus !== E.ACCOUNT_STATUS.ACTIVE) return;
  if (policy.studentType && owner.studentType !== policy.studentType) return;
  let recipients;
  if (policy.audience === 'student') recipients = [owner];
  else {
    const advisorId = policy.audience === 'assigned' ? context.advisorId : owner.assignedAdvisor;
    const filter = policy.audience === 'coordinators'
      ? { role: E.ROLES.COORDINATOR }
      : { _id: advisorId, role: E.ROLES.ADVISOR, 'advising.isMember': true };
    if (policy.audience !== 'coordinators' && (!advisorId || owner.studentType !== E.STUDENT_TYPES.ADVISING)) return;
    recipients = await Staff.find({ ...filter, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).session(session).lean();
  }
  const occurrence = context.occurrence ?? 'once';
  for (const recipient of recipients) {
    await createNotification({
      recipient: recipient._id, type, title: context.title || policy.title,
      message: (context.message || `${owner.fullName} (${owner.studentId}): ${policy.title}.`).slice(0, 2000),
      entity: context.entity, link: policy.link(context),
      dedupeKey: `${type}:${context.entity.kind}:${context.entity.id}:${occurrence}:${recipient._id}`,
    }, { session });
  }
}
