// Req 40 — POST /api/slot-change-requests.
// Run from the backend/ folder: node --test src/controllers/slotChangeRequest.test.js
// Fixtures are tracked in swapRequestTestUtils.js and deleted by _id only.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { Schedule, Section, SlotChangeRequest } from '../models/index.js';
import {
  api, tokenFor, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer,
  makeTerm, makeStudent, makeStaff, makeGroup, makeCourse, makeOffering, makeSection,
  itemFor, makeSchedule, makeSlotChangeRequest,
} from './swapRequestTestUtils.js';

const fx = { sectionIds: [] };
let scenarioNumber = 0;

async function makeScenario({ state = E.SCHEDULE_STATES.READY_FOR_REVIEW, deadlinePassed = false } = {}) {
  scenarioNumber += 1;
  const year = (deadlinePassed ? 1800 : 4000) + Math.floor(Math.random() * 900);
  const now = new Date();
  const term = await makeTerm({
    academicYear: `${year}/${year + 1}`,
    season: E.SEASONS.WINTER,
    isCurrent: false,
    advisingDeadline: deadlinePassed ? new Date(now.getTime() - 1000) : new Date(now.getTime() + 86400000),
  });
  const student = await makeStudent(11000 + scenarioNumber, { studentType: E.STUDENT_TYPES.ADVISING });
  const group = await makeGroup(term, 1100 + scenarioNumber);
  const course = await makeCourse(`SC ${100 + scenarioNumber}`, scenarioNumber);
  const offering = await makeOffering(term, course);
  const lecture = await makeSection({
    offering, term, course, type: E.COMPONENT_TYPES.LECTURE, groupNumber: 1,
    day: 'SAT', startMinute: 510, endMinute: 555, room: `SC-${scenarioNumber}-L`,
  });
  const tutorial = await makeSection({
    offering, term, course, type: E.COMPONENT_TYPES.TUTORIAL, groupNumber: 2,
    day: 'SUN', startMinute: 570, endMinute: 615, room: `SC-${scenarioNumber}-T`,
  });
  await Section.updateOne({ _id: lecture._id }, { $set: { assignedCount: 4 } });
  await Section.updateOne({ _id: tutorial._id }, { $set: { assignedCount: 5 } });
  fx.sectionIds.push(lecture._id, tutorial._id);

  const schedule = await makeSchedule(student, term, {
    kind: E.SCHEDULE_KINDS.ADVISING,
    state,
    standardGroup: group,
    items: [itemFor(course, offering, {
      lecture: lecture._id,
      tutorial: tutorial._id,
    })],
  });
  return {
    term,
    student,
    course,
    schedule,
    item: schedule.items[0],
    lecture,
    tutorial,
  };
}

async function snapshotScenario(scenario) {
  return {
    schedule: await Schedule.findById(scenario.schedule._id).lean(),
    sections: await Section.find({ _id: { $in: [scenario.lecture._id, scenario.tutorial._id] } }).lean(),
  };
}

async function assertNoRequestCreated(scenario, action) {
  const beforeCount = await SlotChangeRequest.countDocuments({
    schedule: scenario.schedule._id,
    scheduleItem: scenario.item._id,
  });
  const before = await snapshotScenario(scenario);
  const response = await action();
  const afterCount = await SlotChangeRequest.countDocuments({
    schedule: scenario.schedule._id,
    scheduleItem: scenario.item._id,
  });
  const after = await snapshotScenario(scenario);
  assert.equal(afterCount, beforeCount);
  assert.deepEqual(after, before);
  return response;
}

before(async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set — run these tests from the backend/ folder with a backend/.env.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see backend/.env.example).');
  await connectDb();
  await startTestServer(app);
});

after(async () => {
  await Section.updateMany({ _id: { $in: fx.sectionIds } }, { $set: { assignedCount: 0 } });
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

test('40: happy path creates a pending request and preserves schedule sections', async () => {
  const scenario = await makeScenario();
  const before = await snapshotScenario(scenario);
  const response = await api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: {
      scheduleItemId: scenario.item._id,
      componentType: E.COMPONENT_TYPES.LECTURE,
      preferenceNote: '  Prefer a morning slot.  ',
    },
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.status, E.SLOT_CHANGE_STATUS.PENDING);
  assert.equal(response.body.componentType, E.COMPONENT_TYPES.LECTURE);
  assert.equal(response.body.preferenceNote, 'Prefer a morning slot.');
  assert.equal(response.body.course.code, scenario.course.code);
  assert.equal(response.body.course.name, scenario.course.name);
  assert.equal(response.body.currentSlot.type, E.COMPONENT_TYPES.LECTURE);
  assert.equal(response.body.currentSlot.groupNumber, scenario.lecture.groupNumber);

  const stored = await SlotChangeRequest.findOne({ schedule: scenario.schedule._id }).lean();
  assert.equal(stored.status, E.SLOT_CHANGE_STATUS.PENDING);
  assert.equal(String(stored.course), String(scenario.course._id));
  assert.equal(stored.componentType, E.COMPONENT_TYPES.LECTURE);
  assert.equal(String(stored.currentSection), String(scenario.lecture._id));
  assert.equal(stored.preferenceNote, 'Prefer a morning slot.');
  assert.deepEqual(await snapshotScenario(scenario), before);
});

test('40: no note creates a pending request without a preference note', async () => {
  const scenario = await makeScenario();
  const response = await api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.TUTORIAL },
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.preferenceNote, undefined);
  assert.equal((await SlotChangeRequest.findOne({ schedule: scenario.schedule._id })).preferenceNote, undefined);
});

test('40: draft and processed schedules are rejected with 409', async () => {
  for (const state of [E.SCHEDULE_STATES.DRAFT, E.SCHEDULE_STATES.PROCESSED]) {
    const scenario = await makeScenario({ state });
    const response = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
      token: tokenFor(scenario.student),
      method: 'POST',
      json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LECTURE },
    }));
    assert.equal(response.status, 409);
  }
});

test('40: advising deadline passed is rejected with 409', async () => {
  const scenario = await makeScenario({ deadlinePassed: true });
  const response = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LECTURE },
  }));
  assert.equal(response.status, 409);
});

test('40: item outside the schedule is rejected with 404', async () => {
  const scenario = await makeScenario();
  const other = await makeScenario();
  const response = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: other.item._id, componentType: E.COMPONENT_TYPES.LECTURE },
  }));
  assert.equal(response.status, 404);
});

test('40: unassigned component, invalid component and invalid item are rejected with 400', async () => {
  const scenario = await makeScenario();
  const missingComponent = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LAB },
  }));
  assert.equal(missingComponent.status, 400);

  const invalidComponent = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: 'seminar' },
  }));
  assert.equal(invalidComponent.status, 400);

  const invalidItem = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: 'not-an-object-id', componentType: E.COMPONENT_TYPES.LECTURE },
  }));
  assert.equal(invalidItem.status, 400);
});

test('40: note longer than 500 characters is rejected with 400', async () => {
  const scenario = await makeScenario();
  const response = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: {
      scheduleItemId: scenario.item._id,
      componentType: E.COMPONENT_TYPES.LECTURE,
      preferenceNote: 'x'.repeat(501),
    },
  }));
  assert.equal(response.status, 400);
});

test('40: duplicate component is rejected, but a different component is allowed', async () => {
  const scenario = await makeScenario();
  const first = await api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LECTURE },
  });
  assert.equal(first.status, 201);

  const duplicate = await assertNoRequestCreated(scenario, () => api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LECTURE },
  }));
  assert.equal(duplicate.status, 409);

  const differentComponent = await api('/slot-change-requests', {
    token: tokenFor(scenario.student),
    method: 'POST',
    json: { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.TUTORIAL },
  });
  assert.equal(differentComponent.status, 201);
});

test('40: normal student, advisor and unauthenticated caller are rejected', async () => {
  const scenario = await makeScenario();
  const normal = await makeStudent(19000 + scenarioNumber);
  const advisor = await makeStaff({
    name: `Slot Advisor ${scenarioNumber}`,
    email: `slot-advisor-${scenarioNumber}@guc.edu.eg`,
    role: E.ROLES.ADVISOR,
  });
  const body = { scheduleItemId: scenario.item._id, componentType: E.COMPONENT_TYPES.LECTURE };

  const normalResponse = await api('/slot-change-requests', {
    token: tokenFor(normal), method: 'POST', json: body,
  });
  assert.equal(normalResponse.status, 403);

  const advisorResponse = await api('/slot-change-requests', {
    token: tokenFor(advisor), method: 'POST', json: body,
  });
  assert.equal(advisorResponse.status, 403);

  const unauthenticated = await api('/slot-change-requests', { method: 'POST', json: body });
  assert.equal(unauthenticated.status, 401);
});
