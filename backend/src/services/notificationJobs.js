import { randomUUID } from 'node:crypto';
import Notification from '../models/Notification.js';
import { Student, Staff } from '../models/User.js';
import { TermStanding } from '../models/AcademicRecord.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import * as E from '../constants/index.js';
import { createNotification, notify } from './notificationService.js';
import { financialReversalNeedsAction } from './financialReversalService.js';
import { sendEmail } from './emailService.js';
import { notificationEmailAllowed, notificationEmailDelivery } from './notificationEmailPolicy.js';
import { generateAppointmentReminders } from './appointmentService.js';

const HOUR = 60 * 60 * 1000;
function deadlineMessage(count, term) {
  const zone = term.timezone || 'Africa/Cairo';
  const deadline = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(term.advisingDeadline);
  return `You have ${count} open advising schedule${count === 1 ? '' : 's'} for ${term.name}. Please check the system before ${deadline} (${zone}).`;
}
const chronologicalTermNumber = (r) => Number(r.academicYear.slice(0, 4)) * 3 + [E.SEASONS.WINTER, E.SEASONS.SPRING, E.SEASONS.SUMMER].indexOf(r.season);
export const regularTermNumber = (record) => Number(record.academicYear.slice(0, 4)) * 2 + (record.season === E.SEASONS.SPRING ? 1 : 0);

// Historical cached counts are not authoritative; require the actual adjacent regular terms.
export function probationWarningTerm(records) {
  const regular = records.filter((r) => [E.SEASONS.WINTER, E.SEASONS.SPRING].includes(r.season))
    .sort((a, b) => regularTermNumber(b) - regularTermNumber(a));
  const [second, first, earlier] = regular;
  if (!second || !first || second.standing !== E.ACADEMIC_STANDING.PROBATION || first.standing !== E.ACADEMIC_STANDING.PROBATION
    || regularTermNumber(second) - regularTermNumber(first) !== 1) return null;
  // Warn once at the second semester, not again at the third or later.
  if (earlier?.standing === E.ACADEMIC_STANDING.PROBATION && regularTermNumber(first) - regularTermNumber(earlier) === 1) return null;
  return second;
}

export async function generateProbationWarnings(now = new Date()) {
  const current = await AcademicTerm.findOne({ isCurrent: true }).lean();
  const students = Student.find({ studentType: E.STUDENT_TYPES.ADVISING, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).lean().cursor();
  for await (const student of students) {
    const records = await TermStanding.find({ student: student._id }).populate('term', 'termEnd').lean();
    const completed = records.filter((r) => r.term?.termEnd ? r.term.termEnd <= now
      : current && chronologicalTermNumber(r) < chronologicalTermNumber(current));
    const second = probationWarningTerm(completed);
    if (!second || second.probationWarningSentAt) continue;
    await createNotification({
      recipient: student._id, type: E.NOTIFICATION_TYPES.PROBATION_WARNING,
      title: 'Academic probation warning',
      message: `You remained on probation for two consecutive semesters, ending in ${second.season} ${second.academicYear}. `
        + 'If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your advisor.',
      entity: { kind: 'TermStanding', id: second._id }, link: '/student/academic-history',
      email: notificationEmailDelivery(student.email), dedupeKey: `probation-warning:${student._id}:${second._id}`,
    });
  }
}

export async function openScheduleCount(termId, recipient) {
  const studentFilter = { studentType: E.STUDENT_TYPES.ADVISING, accountStatus: E.ACCOUNT_STATUS.ACTIVE };
  if (recipient.role === E.ROLES.ADVISOR) studentFilter.assignedAdvisor = recipient._id;
  else if (recipient.role !== E.ROLES.COORDINATOR) return 0;
  const ids = await Student.distinct('_id', studentFilter);
  const [result] = await Schedule.aggregate([
    { $match: { student: { $in: ids }, term: termId, kind: E.SCHEDULE_KINDS.ADVISING } },
    { $sort: { revision: -1, updatedAt: -1, _id: -1 } },
    { $group: { _id: '$student', state: { $first: '$state' } } },
    { $match: { state: { $in: [E.SCHEDULE_STATES.DRAFT, E.SCHEDULE_STATES.READY_FOR_REVIEW] } } },
    { $count: 'count' },
  ]);
  return result?.count || 0;
}

export async function generateDeadlineReminders(now = new Date()) {
  const terms = await AcademicTerm.find({ advisingDeadline: { $gt: now, $lte: new Date(now.getTime() + 48 * HOUR) }, termEnd: { $gt: now } }).lean();
  const recipients = await Staff.find({ accountStatus: E.ACCOUNT_STATUS.ACTIVE, $or: [
    { role: E.ROLES.COORDINATOR }, { role: E.ROLES.ADVISOR, 'advising.isMember': true },
  ] }).lean();
  for (const term of terms) {
    for (const recipient of recipients) {
      const count = await openScheduleCount(term._id, recipient);
      if (!count) continue;
      await createNotification({
        recipient: recipient._id, type: E.NOTIFICATION_TYPES.ADVISING_DEADLINE_REMINDER,
        title: 'Advising deadline approaching',
        message: deadlineMessage(count, term),
        entity: { kind: 'AcademicTerm', id: term._id },
        link: `/students?studentType=advising${recipient.role === E.ROLES.ADVISOR ? `&advisor=${recipient._id}` : ''}`,
        email: notificationEmailDelivery(recipient.email),
        dedupeKey: `deadline-reminder:${term._id}:${term.advisingDeadline.toISOString()}:48h:${recipient._id}`,
      });
    }
  }
}

export async function generateFinancialReversalNotifications() {
  const requests = ExtraHoursRequest.find({
    'decision.status': E.DECISION_STATUS.APPROVED, 'settlement.status': E.SETTLEMENT_STATUS.CANCELLED,
    'settlement.activeRecord': { $ne: null }, 'cancellation.cancelledAt': { $ne: null }, revokedAt: null,
  }).lean().cursor();
  for await (const request of requests) {
    const record = await FinancialRecord.findById(request.settlement.activeRecord).lean();
    if (!record || !financialReversalNeedsAction(record, request)) continue;
    await notify(E.NOTIFICATION_TYPES.FINANCIAL_REVERSAL_REQUESTED, {
      studentId: request.student, entity: { kind: 'FinancialRecord', id: record._id },
      message: `Cancelled extra-hours charge ${record.reference} for ${record.amount} ${record.currency || 'EGP'} requires a refund or deferred-charge cancellation. Reason: ${request.cancellation.reason || 'Extra hours cancelled.'}`,
    });
  }
}

export async function deliverNotificationEmails(now = new Date(), deliverEmail = sendEmail) {
  // Bound each tick so a mail outage does not monopolize the server.
  for (let i = 0; i < 50; i += 1) {
    const claimToken = randomUUID();
    const notification = await Notification.findOneAndUpdate({
      'email.requested': true, 'email.status': 'pending',
      $and: [
        { $or: [{ 'email.nextAttemptAt': null }, { 'email.nextAttemptAt': { $lte: now } }] },
        { $or: [{ 'email.claimedUntil': null }, { 'email.claimedUntil': { $lte: now } }] },
      ],
    }, { $set: { 'email.claimToken': claimToken, 'email.claimedUntil': new Date(now.getTime() + 5 * 60 * 1000) } },
    { sort: { createdAt: 1 }, new: true }).lean();
    if (!notification) break;
    const claim = { _id: notification._id, 'email.claimToken': claimToken };
    const release = { 'email.claimToken': '', 'email.claimedUntil': '' };
    try {
      const recipient = await (notification.type === E.NOTIFICATION_TYPES.PROBATION_WARNING ? Student : Staff).findById(notification.recipient).lean();
      let message = notification.message;
      let eligible = recipient?.accountStatus === E.ACCOUNT_STATUS.ACTIVE;
      if (notification.type === E.NOTIFICATION_TYPES.PROBATION_WARNING) eligible &&= recipient.studentType === E.STUDENT_TYPES.ADVISING;
      if (notification.type === E.NOTIFICATION_TYPES.ADVISING_DEADLINE_REMINDER) {
        const term = await AcademicTerm.findById(notification.entity.id).lean();
        eligible &&= Boolean(term && term.advisingDeadline > now
          && notification.dedupeKey.includes(term.advisingDeadline.toISOString())
          && (recipient.role !== E.ROLES.ADVISOR || recipient.advising?.isMember));
        if (eligible) {
          const count = await openScheduleCount(term._id, recipient);
          eligible = count > 0;
          if (eligible) message = deadlineMessage(count, term);
        }
      }
      if (!eligible || !notificationEmailAllowed(recipient?.email)) {
        await Notification.updateOne(claim, { $set: { 'email.status': 'skipped' }, $unset: release });
        continue;
      }
      const result = await deliverEmail({ to: recipient.email, subject: notification.title,
        text: `${message}\n\nSign in to the USMS system to view the details.` });
      if (!result?.delivered) {
        await Notification.updateOne(claim, { $set: { 'email.nextAttemptAt': new Date(now.getTime() + HOUR) }, $unset: release });
        continue;
      }
      await Notification.updateOne(claim, { $set: { 'email.status': 'sent', 'email.sentAt': now }, $inc: { 'email.attempts': 1 }, $unset: { ...release, 'email.error': '', 'email.nextAttemptAt': '' } });
      if (notification.type === E.NOTIFICATION_TYPES.PROBATION_WARNING) {
        await TermStanding.updateOne({ _id: notification.entity.id }, { $set: { probationWarningSentAt: now } });
      }
    } catch (error) {
      const attempts = (notification.email.attempts || 0) + 1;
      await Notification.updateOne(claim, { $set: { 'email.status': attempts >= 5 ? 'failed' : 'pending',
        'email.error': error.message.slice(0, 500), 'email.nextAttemptAt': new Date(now.getTime() + Math.min(24 * HOUR, 60000 * 2 ** attempts)) },
      $inc: { 'email.attempts': 1 }, $unset: release });
      console.error(`Notification email ${notification._id} failed: ${error.message}`);
    }
  }
}

export function startNotificationJobs() {
  let running = false;
  let nextProbationCheck = 0;
  let nextAppointmentReminderCheck = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (Date.now() >= nextProbationCheck) {
        await generateProbationWarnings();
        nextProbationCheck = Date.now() + HOUR;
      }
      await generateDeadlineReminders();
      await generateFinancialReversalNotifications();
      if (Date.now() >= nextAppointmentReminderCheck) {
        await generateAppointmentReminders();
        nextAppointmentReminderCheck = Date.now() + HOUR;
      }
      await deliverNotificationEmails();
    } catch (error) { console.error(`Notification job failed: ${error.message}`); }
    finally { running = false; }
  };
  void tick();
  const timer = setInterval(tick, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
