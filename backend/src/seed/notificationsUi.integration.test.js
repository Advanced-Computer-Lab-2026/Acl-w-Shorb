import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import * as M from '../models/index.js';
import { main, fixtureId } from './notificationsUi.js';
import { loadTemplate } from '../services/scheduleGroupService.js';
import { assertGroupAssignable, assignStudentsToGroup } from '../services/scheduleAssignmentService.js';
import { createMyRequest, completeMyRequest } from '../services/swapRequestService.js';
import { markReadyForStudentReview } from '../services/scheduleReadinessService.js';
import { processAdvisingSchedule } from '../services/scheduleProcessingService.js';
import { fetchAndFormatSchedule, reopenSchedule } from '../services/scheduleService.js';
import { returnAdvisingScheduleToDraft } from '../controllers/scheduleController.js';
import { createMySlotChangeRequest, withdrawMySlotChangeRequestController } from '../controllers/slotChangeRequestController.js';
import { approveSlotChange, rejectSlotChange } from '../services/slotChangeDecisionService.js';
import { submitRequest, decideRequest } from '../services/extraHoursService.js';
import { chooseMyExtraHoursSettlement, payMyExtraHoursRequest, confirmMyExtraHoursDeferral } from '../controllers/extraHoursRequestController.js';
import { createRemovalRequest, decideRemovalRequest } from '../services/mandatoryRemovalService.js';
import { submitGraduationPlan } from '../services/graduationPlanService.js';
import { decidePlan } from '../services/graduationPlanReviewService.js';
import { createExitExamRequest, decideExitExamRequest } from '../services/exitExamService.js';
import { reverseFinancialRecord } from '../services/financialReversalService.js';
import { assignAdvisor } from '../controllers/studentController.js';
import { listMyNotifications, markNotificationRead } from '../controllers/notificationController.js';
import { generateDeadlineReminders, generateProbationWarnings, generateFinancialReversalNotifications } from '../services/notificationJobs.js';

const response = () => ({ locals: {}, status() { return this; }, set() { return this; }, json(body) { this.body = body; return this; } });
test('notification UI fixtures support the documented business actions, reset and cleanup', {
  skip: process.env.NOTIFICATION_UI_INTEGRATION !== '1', timeout: 480000,
}, async (t) => {
  const dbName = `usms_notification_ui_seed${randomBytes(6).toString('hex')}`;
  const keys = ['MONGO_URI', 'NODE_ENV', 'NOTIFICATION_TEST_EMAIL', 'NOTIFICATION_EMAIL_MODE', 'NOTIFICATION_EMAIL_ALLOWLIST'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const uri = new URL(process.env.MONGO_URI); uri.pathname = `/${dbName}`;
  Object.assign(process.env, { MONGO_URI: uri.toString(), NODE_ENV: 'test', NOTIFICATION_TEST_EMAIL: '', NOTIFICATION_EMAIL_MODE: 'allowlist', NOTIFICATION_EMAIL_ALLOWLIST: '' });
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'table', () => {});
  t.after(async () => {
    try { if (mongoose.connection.readyState === 1) { assert.equal(mongoose.connection.name, dbName); await mongoose.connection.dropDatabase(); } }
    finally {
      await mongoose.disconnect();
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    }
  });
  await main([]);
  const student = (key) => M.Student.findById(fixtureId(`student:${key}`));
  async function inbox(user, type, query = {}) {
    const res = response();
    await listMyNotifications({ user, query }, res);
    return res.body.notifications.filter((notice) => notice.type === type);
  }
  const advisor = await M.Staff.findById(fixtureId('advisor'));
  const coordinator = await M.Staff.findById(fixtureId('coordinator'));
  const admin = await M.Staff.findById(fixtureId('admin'));
  const term = await M.AcademicTerm.findById(fixtureId('term'));
  await main([]); // A repeat preserves state instead of replaying notifications.
  assert.equal(await M.Notification.countDocuments({ type: { $ne: 'system' } }), 0);

  await generateProbationWarnings(); await generateDeadlineReminders(); await generateFinancialReversalNotifications();
  assert.equal(await M.Notification.countDocuments({ type: 'probation_warning' }), 1);
  assert.equal(await M.Notification.countDocuments({ type: 'advising_deadline_reminder' }), 2);
  assert.equal(await M.Notification.countDocuments({ type: 'financial_reversal_requested' }), 1);
  assert.equal(await M.Notification.countDocuments({ 'email.requested': true }), 0, 'no fake email is queued');
  for (const staff of [advisor, coordinator]) {
    const [reminder] = await inbox(staff, 'advising_deadline_reminder');
    assert.equal(reminder.link, `/students?studentType=advising${staff.role === 'advisor' ? `&advisor=${staff._id}` : ''}`);
    assert.equal(reminder.actionRequired, false);
  }
  for (const email of ['notify.idle-advisor@guc.edu.eg', 'notify.advisor@guc.edu.eg']) {
    await assignAdvisor({ user: coordinator, params: { id: String(fixtureId('student:review')) }, body: { advisorEmail: email } }, response());
  }

  const group = await loadTemplate(String(fixtureId('group:1')));
  await assertGroupAssignable(group);
  await assignStudentsToGroup(group, 1, [await student('normal-assign')], coordinator);
  const swap = await createMyRequest(String((await student('normal-a'))._id), { desiredGroups: [{ groupId: String(fixtureId('group:2')), tutorialNumber: 2 }] });
  assert.equal((await inbox(await student('normal-a'), 'swap_opened'))[0].link, '/student/swaps?tab=mine');
  await completeMyRequest(String((await student('normal-b'))._id), String(swap.requestId));
  assert.equal(await M.Notification.countDocuments({ type: 'swap_completed' }), 2);

  const reviewer = await student('review');
  const reviewScheduleId = String(fixtureId('schedule:review'));
  await markReadyForStudentReview(reviewScheduleId, advisor);
  const [firstReview] = await inbox(reviewer, 'schedule_ready_for_review');
  assert.equal(firstReview.actionRequired, true);
  await fetchAndFormatSchedule(String(reviewer._id), reviewer.role, reviewScheduleId);
  const returned = response();
  await returnAdvisingScheduleToDraft({ params: { scheduleId: reviewScheduleId }, user: advisor }, returned);
  assert.equal(returned.body.schedule.state, 'draft');
  assert.equal(returned.body.schedule.revision, 2);
  await assert.rejects(fetchAndFormatSchedule(String(reviewer._id), reviewer.role, reviewScheduleId), { status: 404 });
  const [hiddenReview] = await inbox(reviewer, 'schedule_ready_for_review');
  assert.equal(hiddenReview.actionRequired, false);
  assert.equal(hiddenReview.link, null);
  assert.deepEqual(await inbox(reviewer, 'schedule_ready_for_review', { actionRequiredOnly: 'true' }), []);
  await markReadyForStudentReview(reviewScheduleId, coordinator);
  const [secondReview, originalReview] = await inbox(reviewer, 'schedule_ready_for_review');
  assert.equal(secondReview.actionRequired, true);
  assert.equal(originalReview.actionRequired, false);
  assert.equal(String(originalReview.id), String(firstReview.id));
  async function slotRequest(componentType) {
    const schedule = await M.Schedule.findById(fixtureId('schedule:review'));
    const section = await M.Section.findById(schedule.items[0].sections[componentType]);
    await createMySlotChangeRequest({ user: reviewer, body: { scheduleItemId: String(schedule.items[0]._id), componentType,
      meetingId: String(section.meetings[0]._id), preferenceNote: 'Notification fixture UI workflow.' } }, response());
    return M.SlotChangeRequest.findOne({ student: reviewer._id, status: 'pending' });
  }
  let change = await slotRequest('tutorial');
  await approveSlotChange(String(change._id), advisor, { approvedSectionId: String(fixtureId('section:NTF 902:tutorial:2')), responseNote: 'Approved tutorial.' });
  assert.equal((await inbox(reviewer, 'slot_change_decided'))[0].link, '/student/slot-changes/new?tab=history');
  change = await slotRequest('lecture');
  await withdrawMySlotChangeRequestController({ user: reviewer, params: { id: String(change._id) } }, response());
  change = await slotRequest('tutorial');
  await rejectSlotChange(String(change._id), coordinator, { responseNote: 'Keep your current tutorial.' });
  await processAdvisingSchedule(String(fixtureId('schedule:review')), advisor);
  await reopenSchedule(String(fixtureId('schedule:review')), 'Notification reopen test.', advisor);
  for (const type of ['schedule_reopened', 'schedule_processed', 'schedule_ready_for_review']) {
    const [notice] = await inbox(reviewer, type);
    assert.equal(notice.link, null);
    assert.equal(notice.actionRequired, false);
  }
  await markReadyForStudentReview(String(fixtureId('schedule:review')), advisor);
  const [newReview, oldReview] = await inbox(reviewer, 'schedule_ready_for_review');
  assert.equal(String(oldReview.id), String(secondReview.id));
  assert.equal(oldReview.actionRequired, false);
  assert.equal(newReview.actionRequired, true);
  await markNotificationRead({ user: reviewer, params: { id: String(newReview.id) } }, response());
  const [unreadReview] = await inbox(reviewer, 'schedule_ready_for_review', { unreadOnly: 'true' });
  assert.equal(String(unreadReview.id), String(oldReview.id));
  assert.equal(unreadReview.actionRequired, false);
  assert.deepEqual((await inbox(reviewer, 'schedule_ready_for_review', { actionRequiredOnly: 'true' })).map((n) => n.id), [newReview.id]);
  await processAdvisingSchedule(String(fixtureId('schedule:review')), advisor);
  assert.deepEqual(await inbox(reviewer, 'schedule_ready_for_review', { actionRequiredOnly: 'true' }), []);

  for (const [key, status] of [['finance-approve', 'approved'], ['finance-reject', 'rejected']]) {
    const request = await submitRequest(advisor, { student: String(fixtureId(`student:${key}`)), courses: [String(fixtureId('course:904'))], requestedHours: 3 });
    await decideRequest(coordinator, String(request._id), { status, note: 'Notification extra-hours decision.' });
    const notices = await M.Notification.find({ type: 'extra_hours_decided', 'entity.id': request._id }).lean();
    assert.deepEqual(new Set(notices.map((notice) => String(notice.recipient))), new Set([String(advisor._id), String(request.student)]));
    const advisorNotice = notices.find((notice) => notice.recipient.equals(advisor._id));
    assert.equal(advisorNotice.link, `/extra-hours/${request._id}`);
    assert.ok(advisorNotice.message.includes(status) && advisorNotice.message.includes('Notification extra-hours decision.'));
  }
  for (const [key, option] of [['wallet', 'pay_now'], ['defer', 'defer_to_installment']]) {
    const user = await student(key); const params = { id: String(fixtureId(`extra:${key}`)) };
    await chooseMyExtraHoursSettlement({ user, params, body: { option } }, response());
    if (key === 'wallet') await payMyExtraHoursRequest({ user, params, body: { method: 'wallet' } }, response());
    else await confirmMyExtraHoursDeferral({ user, params }, response());
  }
  await main(['--simulate-gateway=failed']);
  await main(['--simulate-gateway=cancelled']);
  await main(['--simulate-gateway=succeeded']);
  const gatewayRecords = await M.FinancialRecord.find({ extraHoursRequest: fixtureId('extra:gateway') }).sort({ 'payment.attempt': 1 });
  assert.deepEqual(gatewayRecords.map((record) => record.status), ['failed', 'cancelled', 'succeeded']);
  for (const key of ['refund', 'reverse-defer', 'pending-reversal']) await reverseFinancialRecord(String(fixtureId(`financial:${key}`)), 'Notification reversal test.', admin);

  const removalSchedule = await M.Schedule.findById(fixtureId('schedule:removal'));
  const removalStudent = await student('removal');
  await markReadyForStudentReview(String(removalSchedule._id), advisor);
  const removalItem = removalSchedule.items[0];
  const removalTutorial = await M.Section.findById(removalItem.sections.tutorial);
  await createMySlotChangeRequest({ user: removalStudent, body: { scheduleItemId: String(removalItem._id),
    componentType: 'tutorial', meetingId: String(removalTutorial.meetings[0]._id), preferenceNote: 'Test closure on removal.' } }, response());
  const removal = await createRemovalRequest(advisor, { studentId: String(removalStudent._id), courseId: String(fixtureId('course:905')),
    termId: String(term._id), reason: 'first_makeup_eligible', details: 'The student can sit a first makeup.' });
  await decideRemovalRequest(coordinator, String(removal.id), { decision: 'approved', note: 'Approved removal.' });
  assert.equal((await inbox(removalStudent, 'schedule_ready_for_review'))[0].link, null);
  assert.match((await inbox(removalStudent, 'slot_change_decided'))[0].message, /course was removed/);
  await submitGraduationPlan(advisor, String(fixtureId('plan')));
  await decidePlan(coordinator, String(fixtureId('plan')), { decision: 'rejected', note: 'Please resubmit for the second decision test.' });
  const [returnedPlan] = await inbox(coordinator, 'graduation_plan_submitted');
  assert.equal(returnedPlan.link, null);
  assert.equal(returnedPlan.actionRequired, false);
  await submitGraduationPlan(advisor, String(fixtureId('plan')));
  const [newPlan, oldPlan] = await inbox(coordinator, 'graduation_plan_submitted');
  assert.equal(newPlan.actionRequired, true);
  assert.equal(oldPlan.actionRequired, false);
  assert.equal(newPlan.link, `/coordinator/graduation-plans/${fixtureId('plan')}`);
  await decidePlan(coordinator, String(fixtureId('plan')), { decision: 'approved', note: 'Plan accepted.' });
  for (const [key, decision] of [['exit-approve', 'approved'], ['exit-reject', 'rejected']]) {
    const request = await createExitExamRequest(advisor, { studentId: String(fixtureId(`student:${key}`)), justification: 'not_offered', explanation: 'No suitable offering before graduation in this notification fixture.' });
    assert.equal((await inbox(coordinator, 'exit_exam_requested'))[0].link, `/coordinator/exit-exams/${request._id}`);
    await decideExitExamRequest(coordinator, String(request._id), { decision, note: 'Notification exit-exam decision.' });
  }
  const expected = ['advisor_assigned_student', 'swap_opened', 'swap_completed', 'schedule_processed', 'schedule_ready_for_review', 'schedule_reopened',
    'slot_change_submitted', 'slot_change_withdrawn', 'slot_change_decided', 'extra_hours_requested', 'extra_hours_decided',
    'payment_succeeded', 'payment_failed', 'deferred_charge_created', 'refund_issued', 'deferred_charge_cancelled',
    'financial_reversal_requested', 'mandatory_removal_requested', 'graduation_plan_submitted', 'graduation_plan_decided',
    'exit_exam_requested', 'exit_exam_decided', 'probation_warning', 'advising_deadline_reminder'];
  const types = await M.Notification.distinct('type');
  expected.forEach((type) => assert.ok(types.includes(type), `${type} is triggerable using the fixtures`));
  await main(['--preview-emails']);
  await main(['--reset', '--scenario=no-open']);
  await generateDeadlineReminders();
  assert.equal(await M.Notification.countDocuments({ type: 'advising_deadline_reminder' }), 0);
  await main(['--reset', '--scenario=outside-window']);
  await generateDeadlineReminders();
  assert.equal(await M.Notification.countDocuments({ type: 'advising_deadline_reminder' }), 0);
  await main(['--reset', '--scenario=expired']);
  await generateDeadlineReminders();
  assert.equal(await M.Notification.countDocuments({ type: 'advising_deadline_reminder' }), 0);
  await main(['--cleanup']);
  assert.equal(await M.User.countDocuments(), 0);
  assert.equal(await M.Course.countDocuments(), 0);
  assert.equal(await M.Notification.countDocuments(), 0);
});
