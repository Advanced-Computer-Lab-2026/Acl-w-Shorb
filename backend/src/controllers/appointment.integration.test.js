// Advising Desk (Appointments) Integration Tests
// Run with: APPOINTMENT_INTEGRATION=1 node --test src/controllers/appointment.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, Section, Staff, Student,
  OfficeHourSlot, Appointment, QueueEntry
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';
import * as E from '../constants/index.js';

const DAY = 24 * 60 * 60 * 1000;

test('Appointment: Office Hour Slot CRUD', {
  skip: process.env.APPOINTMENT_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/appointments${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  // ---- fixtures ----
  const tag = randomBytes(3).toString('hex');
  const year = 2026 + parseInt(tag.slice(0, 2), 16) % 10; // unique year per test
  const advisor = await Staff.create({ email: `advisor-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor ${tag}`, role: E.ROLES.ADVISOR, advising: { isMember: true } });
  const student = await Student.create({ email: `student-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `55-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Test Term ${tag}`,
    termStart: new Date(`${year}-09-01`), termEnd: new Date(`${year + 1}-02-01`),
    teachingStart: new Date(`${year}-09-01`), teachingEnd: new Date(`${year + 1}-01-15`),
    advisingDeadline: new Date(`${year}-09-10`), swapDeadline: new Date(`${year}-09-14`), // within first 2 weeks of teaching
    isCurrent: false
  });
  const created = { slots: [], appointments: [], queueEntries: [] };
  t.after(async () => {
    await OfficeHourSlot.deleteMany({ _id: { $in: created.slots } });
    await Appointment.deleteMany({ _id: { $in: created.appointments } });
    await QueueEntry.deleteMany({ _id: { $in: created.queueEntries } });
    await AcademicTerm.deleteOne({ _id: term._id });
    await Staff.deleteOne({ _id: advisor._id });
    await Student.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  });

  // Test 1: Advisor creates a recurring slot
  await t.test('Advisor creates recurring office hour slot', async () => {
    const res = await api(advisor, '/slots', 'POST', {
      term: term._id.toString(),
      day: 'MON',
      startTime: '09:00',
      endTime: '10:00',
      location: 'Office 101',
      isRecurring: true,
      recurrenceEndDate: new Date(Date.now() + 30 * DAY).toISOString(),
      status: 'draft'
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body._id);
    assert.equal(res.body.status, 'draft');
    created.slots.push(res.body._id);
  });

  // Test 2: Advisor publishes the slot
  await t.test('Advisor publishes slot', async () => {
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id, status: 'draft' });
    assert.ok(slot);
    const res = await api(advisor, `/slots/${slot._id}/publish`, 'POST');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'published');
    assert.ok(res.body.occurrences && res.body.occurrences.length > 0);
  });

  // Test 3: Student books the slot
  await t.test('Student books published slot', async () => {
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id, status: 'published' });
    assert.ok(slot);
    const res = await api(student, '/book', 'POST', {
      slotId: slot._id.toString(),
      studentNote: 'Need advising on course selection'
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body._id);
    assert.equal(res.body.status, 'booked');
    assert.ok(res.body.qrCode);
    created.appointments.push(res.body._id);
  });

  // Test 4: Student views their appointments
  await t.test('Student views my appointments', async () => {
    const res = await api(student, `/mine?termId=${term._id}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(Array.isArray(res.body));
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].status, 'booked');
  });

  // Test 5: Student checks in via QR
  await t.test('Student checks in via QR', async () => {
    const appointment = await Appointment.findOne({ student: student._id });
    assert.ok(appointment);
    const res = await api(student, '/check-in', 'POST', { qrCode: appointment.qrCode });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.appointment.status, 'checked_in');
    assert.ok(res.body.appointment.queuePosition && res.body.appointment.queuePosition > 0);
    // Verify queue entry created
    const queueEntry = await QueueEntry.findOne({ appointment: appointment._id });
    assert.ok(queueEntry);
    created.queueEntries.push(queueEntry._id);
  });

  // Test 6: Advisor views queue for the date
  await t.test('Advisor views live queue', async () => {
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id });
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const res = await api(advisor, `/queue?slotId=${slot._id}&date=${dateStr}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(Array.isArray(res.body));
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].status, 'waiting');
  });

  // Test 7: Advisor calls next student
  await t.test('Advisor calls next student', async () => {
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id });
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const res = await api(advisor, '/queue/next', 'POST', { slotId: slot._id.toString(), date: dateStr });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'serving');
    // Verify appointment status updated
    const appointment = await Appointment.findOne({ student: student._id });
    assert.equal(appointment.status, 'serving');
  });

  // Test 8: Advisor completes appointment
  await t.test('Advisor completes appointment', async () => {
    const appointment = await Appointment.findOne({ student: student._id, status: 'serving' });
    assert.ok(appointment);
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id });
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const res = await api(advisor, `/queue/complete`, 'POST', { slotId: slot._id.toString(), date: dateStr });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'completed');
  });

  // Test 9: Student views updated appointment
  await t.test('Student sees completed status', async () => {
    const res = await api(student, `/mine?termId=${term._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body[0].status, 'completed');
  });
});

test('Appointment: No-show handling', {
  skip: process.env.APPOINTMENT_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/appointments${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const tag = randomBytes(3).toString('hex');
  const year = 2026 + parseInt(tag.slice(0, 2), 16) % 10; // unique year per test
  const advisor = await Staff.create({ email: `advisor-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor ${tag}`, role: E.ROLES.ADVISOR, advising: { isMember: true } });
  const student = await Student.create({ email: `student-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `55-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Test Term ${tag}`,
    termStart: new Date(`${year}-09-01`), termEnd: new Date(`${year + 1}-02-01`),
    teachingStart: new Date(`${year}-09-01`), teachingEnd: new Date(`${year + 1}-01-15`),
    advisingDeadline: new Date(`${year}-09-10`), swapDeadline: new Date(`${year}-09-14`), // within first 2 weeks of teaching
    isCurrent: false
  });
  const created = { slots: [], appointments: [], queueEntries: [] };
  t.after(async () => {
    await OfficeHourSlot.deleteMany({ _id: { $in: created.slots } });
    await Appointment.deleteMany({ _id: { $in: created.appointments } });
    await QueueEntry.deleteMany({ _id: { $in: created.queueEntries } });
    await AcademicTerm.deleteOne({ _id: term._id });
    await Staff.deleteOne({ _id: advisor._id });
    await Student.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  });

  // Setup: create published slot and booked appointment
  const slot = await OfficeHourSlot.create({
    advisor: advisor._id, term: term._id, day: 'MON', startMinute: 540, endMinute: 600,
    location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY),
    status: 'published'
  });
  // Generate occurrences
  const { getSlotOccurrences } = await import('../services/appointmentService.js');
  const occurrences = getSlotOccurrences(slot, term);
  slot.occurrences = occurrences;
  await slot.save();
  created.slots.push(slot._id);

  const occurrenceDate = occurrences[0].date;
  const appointment = await Appointment.create({
    slot: slot._id, student: student._id, advisor: advisor._id, appointmentDate: occurrenceDate,
    status: 'booked', qrCode: randomBytes(16).toString('hex')
  });
  created.appointments.push(appointment._id);

  // Student checks in
  await api(student, '/check-in', 'POST', { qrCode: appointment.qrCode });

  // Advisor marks no-show
  await t.test('Advisor marks no-show', async () => {
    const slot = await OfficeHourSlot.findOne({ advisor: advisor._id });
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const appointment = await Appointment.findOne({ student: student._id });
    const res = await api(advisor, '/queue/no-show', 'POST', { slotId: slot._id.toString(), date: dateStr, appointmentId: appointment._id.toString() });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'no_show');
  });

  // Verify appointment marked no_show
  await t.test('Appointment marked no_show', async () => {
    const appt = await Appointment.findOne({ student: student._id });
    assert.equal(appt.status, 'no_show');
  });
});

test('Appointment: Cancellation flow', {
  skip: process.env.APPOINTMENT_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/appointments${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const tag = randomBytes(3).toString('hex');
  const year = 2026 + parseInt(tag.slice(0, 2), 16) % 10; // unique year per test
  const advisor = await Staff.create({ email: `advisor-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor ${tag}`, role: E.ROLES.ADVISOR, advising: { isMember: true } });
  const student = await Student.create({ email: `student-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `55-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Test Term ${tag}`,
    termStart: new Date(`${year}-09-01`), termEnd: new Date(`${year + 1}-02-01`),
    teachingStart: new Date(`${year}-09-01`), teachingEnd: new Date(`${year + 1}-01-15`),
    advisingDeadline: new Date(`${year}-09-10`), swapDeadline: new Date(`${year}-09-14`), // within first 2 weeks of teaching
    isCurrent: false
  });
  const created = { slots: [], appointments: [], queueEntries: [] };
  t.after(async () => {
    await OfficeHourSlot.deleteMany({ _id: { $in: created.slots } });
    await Appointment.deleteMany({ _id: { $in: created.appointments } });
    await QueueEntry.deleteMany({ _id: { $in: created.queueEntries } });
    await AcademicTerm.deleteOne({ _id: term._id });
    await Staff.deleteOne({ _id: advisor._id });
    await Student.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  });

  // Setup: create published slot and booked appointment
  const slot = await OfficeHourSlot.create({
    advisor: advisor._id, term: term._id, day: 'MON', startMinute: 540, endMinute: 600,
    location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY),
    status: 'published'
  });
  const { getSlotOccurrences } = await import('../services/appointmentService.js');
  const occurrences = getSlotOccurrences(slot, term);
  slot.occurrences = occurrences;
  await slot.save();
  created.slots.push(slot._id);

  const occurrenceDate = occurrences[0].date;
  const appointment = await Appointment.create({
    slot: slot._id, student: student._id, advisor: advisor._id, appointmentDate: occurrenceDate,
    status: 'booked', qrCode: randomBytes(16).toString('hex')
  });
  created.appointments.push(appointment._id);

  // Student cancels appointment
  await t.test('Student cancels appointment', async () => {
    const res = await api(student, `/${appointment._id}/cancel`, 'PATCH', { reason: 'Schedule conflict' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'cancelled');
  });

  // Verify appointment cancelled
  await t.test('Appointment marked cancelled', async () => {
    const appt = await Appointment.findOne({ student: student._id });
    assert.equal(appt.status, 'cancelled');
  });

  // Verify slot available again
  await t.test('Slot available for booking again', async () => {
    const res = await api(student, '/book', 'POST', {
      slotId: slot._id.toString(),
      studentNote: 'Re-booking'
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.status, 'booked');
    created.appointments.push(res.body._id);
  });
});

test('Appointment: Authorization checks', {
  skip: process.env.APPOINTMENT_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/appointments${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const tag = randomBytes(3).toString('hex');
  const year = 2026 + parseInt(tag.slice(0, 2), 16) % 10; // unique year per test
  const advisor1 = await Staff.create({ email: `advisor1-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor1 ${tag}`, role: E.ROLES.ADVISOR });
  const advisor2 = await Staff.create({ email: `advisor2-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor2 ${tag}`, role: E.ROLES.ADVISOR });
  const student = await Student.create({ email: `student-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `55-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Test Term ${tag}`,
    termStart: new Date(`${year}-09-01`), termEnd: new Date(`${year + 1}-02-01`),
    teachingStart: new Date(`${year}-09-01`), teachingEnd: new Date(`${year + 1}-01-15`),
    advisingDeadline: new Date(`${year}-09-10`), swapDeadline: new Date(`${year}-09-14`), // within first 2 weeks of teaching
    isCurrent: false
  });
  const created = { slots: [], appointments: [] };
  t.after(async () => {
    await OfficeHourSlot.deleteMany({ _id: { $in: created.slots } });
    await Appointment.deleteMany({ _id: { $in: created.appointments } });
    await AcademicTerm.deleteOne({ _id: term._id });
    await Staff.deleteOne({ _id: advisor1._id });
    await Staff.deleteOne({ _id: advisor2._id });
    await Student.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  });

  // Advisor1 creates slot
  const res1 = await api(advisor1, '/slots', 'POST', {
    term: term._id.toString(), day: 'MON', startTime: '09:00', endTime: '10:00',
    location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY).toISOString(),
    status: 'draft'
  });
  assert.equal(res1.status, 201);
  created.slots.push(res1.body._id);

  // Advisor2 tries to publish advisor1's slot - should fail
  await t.test('Advisor2 cannot publish advisor1 slot', async () => {
    const res = await api(advisor2, `/slots/${res1.body._id}/publish`, 'POST');
    assert.equal(res.status, 403, JSON.stringify(res.body));
  });

  // Advisor1 publishes
  await api(advisor1, `/slots/${res1.body._id}/publish`, 'POST');

  // Student books
  const slot = await OfficeHourSlot.findById(res1.body._id);
  const { getSlotOccurrences } = await import('../services/appointmentService.js');
  const occurrences = getSlotOccurrences(slot, term);
  slot.occurrences = occurrences;
  await slot.save();

  const res2 = await api(student, '/book', 'POST', {
    slotId: slot._id.toString(), studentNote: 'Test'
  });
  assert.equal(res2.status, 201);
  created.appointments.push(res2.body._id);

  // Advisor2 tries to call next on advisor1's slot - should fail
  await t.test('Advisor2 cannot call next on advisor1 slot', async () => {
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const res = await api(advisor2, '/queue/next', 'POST', { slotId: slot._id.toString(), date: dateStr });
    assert.equal(res.status, 403, JSON.stringify(res.body));
  });

  // Advisor2 tries to view advisor1's queue - should fail
  await t.test('Advisor2 cannot view advisor1 queue', async () => {
    const occurrenceDate = slot.occurrences[0].date;
    const dateStr = new Date(occurrenceDate).toISOString().split('T')[0];
    const res = await api(advisor2, `/queue?slotId=${slot._id}&date=${dateStr}`);
    assert.equal(res.status, 403, JSON.stringify(res.body));
  });

  // Student2 cannot cancel student1's appointment
  const student2 = await Student.create({ email: `student2-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student2 ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `66-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  t.after(async () => { await Student.deleteOne({ _id: student2._id }); });

  await t.test('Student2 cannot cancel student1 appointment', async () => {
    const res = await api(student2, `/${res2.body._id}/cancel`, 'PATCH', { reason: 'Test' });
    assert.equal(res.status, 403, JSON.stringify(res.body));
  });
});

test('Appointment: Edge cases', {
  skip: process.env.APPOINTMENT_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/appointments${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const tag = randomBytes(3).toString('hex');
  const year = 2026 + parseInt(tag.slice(0, 2), 16) % 10; // unique year per test
  const advisor = await Staff.create({ email: `advisor-${tag}@guc.edu.eg`, passwordHash: 'x', fullName: `Advisor ${tag}`, role: E.ROLES.ADVISOR, advising: { isMember: true } });
  const student = await Student.create({ email: `student-${tag}@student.guc.edu.eg`, passwordHash: 'x', fullName: `Student ${tag}`, studentType: E.STUDENT_TYPES.ADVISING, studentId: `55-${parseInt(tag, 16).toString().padStart(4, '0').slice(-4)}`, major: 'CS', currentSemester: 5 });
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Test Term ${tag}`,
    termStart: new Date(`${year}-09-01`), termEnd: new Date(`${year + 1}-02-01`),
    teachingStart: new Date(`${year}-09-01`), teachingEnd: new Date(`${year + 1}-01-15`),
    advisingDeadline: new Date(`${year}-09-10`), swapDeadline: new Date(`${year}-09-14`), // within first 2 weeks of teaching
    isCurrent: false
  });
  const created = { slots: [], appointments: [], queueEntries: [] };
  t.after(async () => {
    await OfficeHourSlot.deleteMany({ _id: { $in: created.slots } });
    await Appointment.deleteMany({ _id: { $in: created.appointments } });
    await QueueEntry.deleteMany({ _id: { $in: created.queueEntries } });
    await AcademicTerm.deleteOne({ _id: term._id });
    await Staff.deleteOne({ _id: advisor._id });
    await Student.deleteOne({ _id: student._id });
    await mongoose.disconnect();
  });

  // Create published slot
  const slot = await OfficeHourSlot.create({
    advisor: advisor._id, term: term._id, day: 'MON', startMinute: 540, endMinute: 600,
    location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY),
    status: 'published'
  });
  const { getSlotOccurrences } = await import('../services/appointmentService.js');
  const occurrences = getSlotOccurrences(slot, term);
  slot.occurrences = occurrences;
  await slot.save();
  created.slots.push(slot._id);

  // Test: Double booking prevention
  await t.test('Student cannot double book same slot', async () => {
    const res1 = await api(student, '/book', 'POST', {
      slotId: slot._id.toString(), studentNote: 'First'
    });
    assert.equal(res1.status, 201);
    created.appointments.push(res1.body._id);

    const res2 = await api(student, '/book', 'POST', {
      slotId: slot._id.toString(), studentNote: 'Second'
    });
    assert.equal(res2.status, 400); // Should fail - already booked
  });

  // Test: Cannot check in with invalid QR
  await t.test('Invalid QR code rejected', async () => {
    const res = await api(student, '/check-in', 'POST', { qrCode: 'invalid-qr-code' });
    assert.equal(res.status, 400);
  });

  // Test: Cannot check in twice
  await t.test('Cannot check in twice', async () => {
    const appointment = await Appointment.findOne({ student: student._id, status: 'booked' });
    await api(student, '/check-in', 'POST', { qrCode: appointment.qrCode });
    const res = await api(student, '/check-in', 'POST', { qrCode: appointment.qrCode });
    assert.equal(res.status, 400);
    assert.ok(res.body.message.includes('already'));
  });

  // Test: Student can only check in on appointment date
  await t.test('Cannot check in on wrong date', async () => {
    // Create appointment for future date
    const futureSlot = await OfficeHourSlot.create({
      advisor: advisor._id, term: term._id, day: 'TUE', startMinute: 540, endMinute: 600,
      location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY),
      status: 'published'
    });
    const futureOccurrences = getSlotOccurrences(futureSlot, term);
    futureSlot.occurrences = futureOccurrences;
    await futureSlot.save();
    created.slots.push(futureSlot._id);

    const futureAppointment = await Appointment.create({
      slot: futureSlot._id, student: student._id, advisor: advisor._id, appointmentDate: futureOccurrences[0].date,
      status: 'booked', qrCode: randomBytes(16).toString('hex')
    });
    created.appointments.push(futureAppointment._id);

    // Try to check in today for future appointment
    const res = await api(student, '/check-in', 'POST', { qrCode: futureAppointment.qrCode });
    assert.equal(res.status, 400);
    assert.ok(res.body.message.includes('date'));
  });

  // Test: Cancel published slot removes future appointments
  await t.test('Cancel slot cancels future appointments', async () => {
    const futureSlot = await OfficeHourSlot.create({
      advisor: advisor._id, term: term._id, day: 'WED', startMinute: 540, endMinute: 600,
      location: 'Office 101', isRecurring: true, recurrenceEndDate: new Date(Date.now() + 30 * DAY),
      status: 'published'
    });
    const futureOccurrences = getSlotOccurrences(futureSlot, term);
    futureSlot.occurrences = futureOccurrences;
    await futureSlot.save();
    created.slots.push(futureSlot._id);

    // Book appointment for future slot
    const futureAppointment = await Appointment.create({
      slot: futureSlot._id, student: student._id, advisor: advisor._id, appointmentDate: futureOccurrences[0].date,
      status: 'booked', qrCode: randomBytes(16).toString('hex')
    });
    created.appointments.push(futureAppointment._id);

    // Cancel the slot
    const res = await api(advisor, `/slots/${futureSlot._id}/cancel`, 'PATCH');
    assert.equal(res.status, 200);

    // Appointment should be cancelled
    const appt = await Appointment.findById(futureAppointment._id);
    assert.equal(appt.status, 'cancelled');
  });
});