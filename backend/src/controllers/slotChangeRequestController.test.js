import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, SlotChangeRequest, Student, Staff, Notification } from '../models/index.js';
import { WorkflowService } from '../services/workflowService.js';
import { createMySlotChangeRequest, getMySlotChangeRequests, withdrawMySlotChangeRequestController } from '../controllers/slotChangeRequestController.js';

// Exercise the controller/database boundary while keeping fixtures independent of a live database.
async function invoke(controller, req) {
  let result;
  const res = { status() { return this; }, json(value) { result = value; } };
  await controller(req, res);
  return result;
}
const createSlotChangeRequest = (studentId, body) => invoke(createMySlotChangeRequest, {
  user: { _id: studentId, studentType: E.STUDENT_TYPES.ADVISING }, body,
});
const listMySlotChangeRequests = (studentId, query) => invoke(getMySlotChangeRequests, { user: { _id: studentId }, query });
const withdrawMySlotChangeRequest = (user, requestId) => invoke(withdrawMySlotChangeRequestController, { user, params: { id: requestId } });

const id = () => new mongoose.Types.ObjectId();
const student = { _id: id(), role: E.ROLES.STUDENT };
const query = (value) => ({
  select() { return this; }, lean() { return this; },
  populate() { return this; }, sort() { return this; }, session() { return this; },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});

test('submission rejects invalid component, item id, and preference notes before querying', async () => {
  await assert.rejects(createSlotChangeRequest(student._id, { componentType: 'other' }), { status: 400 });
  await assert.rejects(createSlotChangeRequest(student._id, { componentType: E.COMPONENT_TYPES.LAB, scheduleItemId: 'bad' }), { status: 400 });
  for (const preferenceNote of [{ day: 'SUN' }, 'x'.repeat(E.SLOT_CHANGE_LIMITS.PREFERENCE_NOTE + 1)]) {
    await assert.rejects(createSlotChangeRequest(student._id, { componentType: E.COMPONENT_TYPES.LAB, scheduleItemId: id(), preferenceNote }), { status: 400 });
  }
});

test('listing is scoped to the student and includes reviewer response and replacement slot', async (t) => {
  t.after(() => mock.restoreAll());
  const replacement = { _id: id(), type: E.COMPONENT_TYPES.LAB, groupNumber: 2, meetings: [] };
  mock.method(SlotChangeRequest, 'find', (filter) => {
    assert.equal(filter.student, student._id);
    assert.equal(filter.status, E.SLOT_CHANGE_STATUS.APPROVED);
    return query([{ _id: id(), courseCode: 'CSEN 1', status: filter.status, approvedSection: replacement,
      responseNote: 'Moved to group 2', reviewedBy: { role: E.ROLES.COORDINATOR } }]);
  });
  const [result] = await listMySlotChangeRequests(student._id, { status: E.SLOT_CHANGE_STATUS.APPROVED });
  assert.equal(result.response.approvedSlot.id, replacement._id);
  assert.equal(result.response.note, 'Moved to group 2');
  assert.equal(result.response.reviewedBy.role, E.ROLES.COORDINATOR);
  await assert.rejects(listMySlotChangeRequests(student._id, { status: 'bad' }), { status: 400 });
});

test('submission requires a review-ready schedule before the deadline and an assigned live component', async (t) => {
  t.after(() => mock.restoreAll());
  const term = { _id: id(), termStart: new Date(), isBeforeAdvisingDeadline: () => true };
  const activeTermId = term._id;
  const item = { _id: id(), state: E.SCHEDULE_ITEM_STATES.ACTIVE, sections: {} };
  const schedule = { _id: id(), term, state: E.SCHEDULE_STATES.READY_FOR_REVIEW, items: { id: () => item } };
  mock.method(Student, 'findById', (studentId) => {
    assert.equal(studentId, student._id);
    return query({ ...student, workflow: { term: activeTermId } });
  });
  mock.method(Schedule, 'find', (filter) => {
    assert.equal(filter.student, student._id);
    assert.equal(filter.kind, E.SCHEDULE_KINDS.ADVISING);
    assert.equal(filter.term, activeTermId);
    assert.deepEqual(filter.state.$in, [E.SCHEDULE_STATES.PROCESSED, E.SCHEDULE_STATES.READY_FOR_REVIEW]);
    return query([schedule].filter((candidate) => filter.state.$in.includes(candidate.state)));
  });
  mock.method(AcademicTerm, 'findById', async () => term);
  const submit = () => createSlotChangeRequest(student._id, { scheduleItemId: item._id, componentType: E.COMPONENT_TYPES.LAB });
  schedule.state = E.SCHEDULE_STATES.DRAFT;
  await assert.rejects(submit(), { status: 404 });
  schedule.state = E.SCHEDULE_STATES.PROCESSED;
  await assert.rejects(submit(), { status: 409 });
  schedule.state = E.SCHEDULE_STATES.READY_FOR_REVIEW;
  term.isBeforeAdvisingDeadline = () => false;
  await assert.rejects(submit(), { status: 409 });
  term.isBeforeAdvisingDeadline = () => true;
  await assert.rejects(submit(), { status: 400 });
  item.state = E.SCHEDULE_ITEM_STATES.REVOKED;
  await assert.rejects(submit(), { status: 409 });
});

test('withdrawal atomically checks ownership and pending status, records history and recomputes workflow', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(Student, 'findById', () => query({ ...student, accountStatus: 'active', studentType: 'advising', assignedAdvisor: id() }));
  mock.method(Staff, 'find', () => query([{ _id: id() }]));
  const notification = mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(update.$setOnInsert.type, E.NOTIFICATION_TYPES.SLOT_CHANGE_WITHDRAWN);
    assert.ok(options.session);
  });
  const term = id();
  let ended = false;
  const session = { withTransaction: async (fn) => fn(), endSession: async () => { ended = true; } };
  mock.method(mongoose, 'startSession', async () => session);
  mock.method(SlotChangeRequest, 'findOneAndUpdate', (filter, update, options) => {
    assert.equal(filter.student, student._id);
    assert.equal(filter.status, E.SLOT_CHANGE_STATUS.PENDING);
    assert.equal(options.session, session);
    assert.equal(update.$push.history.by.user, student._id);
    return query({ _id: filter._id, term: { _id: term }, ...update.$set });
  });
  const recompute = mock.method(WorkflowService, 'recomputeForTerm', async (ids, termId, passedSession) => {
    assert.deepEqual(ids, [student._id]);
    assert.equal(termId, term);
    assert.equal(passedSession, session);
  });
  const result = await withdrawMySlotChangeRequest(student, id());
  assert.equal(result.status, E.SLOT_CHANGE_STATUS.WITHDRAWN);
  assert.ok(result.withdrawnAt instanceof Date);
  assert.equal(recompute.mock.callCount(), 1);
  assert.ok(ended);
  assert.equal(notification.mock.callCount(), 1);
});

test('withdrawal rejects missing, foreign, and terminal requests without updating workflow', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(mongoose, 'startSession', async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} }));
  mock.method(SlotChangeRequest, 'findOneAndUpdate', () => query(null));
  let existing = null;
  mock.method(SlotChangeRequest, 'findOne', (filter) => {
    assert.equal(filter.student, student._id);
    return query(existing);
  });
  const recompute = mock.method(WorkflowService, 'recomputeForTerm', async () => {});
  await assert.rejects(withdrawMySlotChangeRequest(student, 'bad'), { status: 400 });
  await assert.rejects(withdrawMySlotChangeRequest(student, id()), { status: 404 });
  for (const status of [E.SLOT_CHANGE_STATUS.APPROVED, E.SLOT_CHANGE_STATUS.REJECTED, E.SLOT_CHANGE_STATUS.WITHDRAWN]) {
    existing = { status };
    await assert.rejects(withdrawMySlotChangeRequest(student, id()), { status: 409 });
  }
  assert.equal(recompute.mock.callCount(), 0);
});

test('submission passes exact meeting identity through duplicate lookup, persistence and response', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(mongoose.connection, 'transaction', async (fn) => fn({}));
  const term = { _id: id(), isBeforeAdvisingDeadline: () => true };
  mock.method(Student, 'findById', () => query({
    ...student,
    workflow: { term: term._id },
    accountStatus: 'active',
    studentType: 'advising',
    assignedAdvisor: id(),
  }));
  mock.method(Staff, 'find', () => query([{ _id: id() }]));
  mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(update.$setOnInsert.type, E.NOTIFICATION_TYPES.SLOT_CHANGE_SUBMITTED);
    assert.ok(options.session);
  });
  const meeting = { _id: id(), day: 'TUE', startMinute: 600, endMinute: 690, room: 'C2' };
  const section = { _id: id(), type: 'tutorial', meetings: [
    { _id: id(), day: 'MON', startMinute: 495, endMinute: 585, room: 'C1' }, meeting,
  ] };
  const item = { _id: id(), course: { _id: id(), name: 'Course' }, courseCode: 'CSEN 1', state: 'active', sections: { tutorial: section } };
  const schedule = { _id: id(), term, state: 'ready_for_review', items: { id: () => item } };
  mock.method(Schedule, 'find', (filter) => {
    assert.equal(filter.term, term._id);
    return query([schedule]);
  });
  mock.method(AcademicTerm, 'findById', async () => term);
  mock.method(SlotChangeRequest, 'findOne', (filter) => {
    assert.deepEqual(filter.$or, [{ meetingId: meeting._id }, { meetingId: null }]);
    return query(null);
  });
  mock.method(Schedule, 'updateOne', (filter, update, options) => {
    assert.deepEqual(filter, { _id: schedule._id, state: E.SCHEDULE_STATES.READY_FOR_REVIEW });
    assert.deepEqual(update, { $inc: { slotChangeRequestVersion: 1 } });
    assert.ok(options.session);
    return Promise.resolve({ modifiedCount: 1 });
  });
  mock.method(SlotChangeRequest, 'create', async ([data]) => {
    assert.equal(String(data.meetingId), String(meeting._id));
    assert.equal(data.currentMeeting.day, 'TUE');
    return [{ ...data, _id: id(), createdAt: new Date() }];
  });
  mock.method(WorkflowService, 'markSlotChangePending', async () => {});
  const result = await createSlotChangeRequest(student._id, {
    scheduleItemId: item._id, componentType: 'tutorial', meetingId: String(meeting._id),
  });
  assert.equal(String(result.meetingId), String(meeting._id));
  assert.equal(result.currentSlot.meetings.length, 1);
});

test('submission loses cleanly when processing wins the schedule-state race', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(mongoose.connection, 'transaction', async (fn) => fn({}));
  const term = { _id: id(), isBeforeAdvisingDeadline: () => true };
  mock.method(Student, 'findById', () => query({ ...student, workflow: { term: term._id } }));
  mock.method(Staff, 'find', () => query([{ _id: id() }]));
  const item = { _id: id(), course: { _id: id(), name: 'Course' }, courseCode: 'CSEN 1', state: 'active', sections: { lecture: { _id: id(), type: 'lecture', meetings: [{ _id: id() }] } } };
  const schedule = { _id: id(), term, state: E.SCHEDULE_STATES.READY_FOR_REVIEW, items: { id: () => item } };
  mock.method(Schedule, 'find', () => query([schedule]));
  mock.method(AcademicTerm, 'findById', async () => term);
  mock.method(SlotChangeRequest, 'findOne', () => query(null));
  mock.method(Schedule, 'updateOne', (filter, update, options) => {
    assert.equal(filter.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
    assert.ok(options.session);
    return Promise.resolve({ modifiedCount: 0 });
  });
  const create = mock.method(SlotChangeRequest, 'create', async () => { throw new Error('must not create a request'); });

  await assert.rejects(
    createSlotChangeRequest(student._id, { scheduleItemId: item._id, componentType: 'lecture' }),
    { status: 409 },
  );
  assert.equal(create.mock.callCount(), 0);
});

