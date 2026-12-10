import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, CourseOffering, Schedule, ScheduleGroup, Section, SlotChangeRequest } from '../models/index.js';
import { assertDuplicationTerms, getOfferingDetails, resolveSectionInstructor, updateSection } from './courseOfferingService.js';

// No database: an unsaved document gives the same Mongoose subdocuments a loaded offering has.
const offering = new CourseOffering({
  instructors: [
    { instructorId: '6ac8fd260de843702de68edf', kind: 'doctor', fullName: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg' },
    { instructorId: '6ac8fd260de843702de68ee8', kind: 'ta', fullName: 'Eng. Hana Tarek', email: 'hana.tarek@guc.edu.eg' },
  ],
});

test('resolveSectionInstructor keeps name and kind when the offering instructors are Mongoose subdocuments (Req 25)', () => {
  const ta = resolveSectionInstructor({ instructorId: '6ac8fd260de843702de68ee8' }, offering.instructors, 'tutorial');
  assert.deepEqual(
    { ...ta, instructorId: String(ta.instructorId) },
    { instructorId: '6ac8fd260de843702de68ee8', kind: 'ta', fullName: 'Eng. Hana Tarek', email: 'hana.tarek@guc.edu.eg' },
  );
  const doctor = resolveSectionInstructor({ email: 'AHMED.FATHY@guc.edu.eg' }, offering.instructors, 'lecture');
  assert.equal(doctor.fullName, 'Dr. Ahmed Fathy');
  assert.equal(doctor.kind, 'doctor');
});

test('resolveSectionInstructor still rejects the wrong kind for the slot type (Req 22, 25)', () => {
  assert.throws(
    () => resolveSectionInstructor({ instructorId: '6ac8fd260de843702de68ee8' }, offering.instructors, 'lecture'),
    { status: 400, message: 'Eng. Hana Tarek is not a doctor; lectures must be taught by a doctor' },
  );
});

const dateFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

function term({ id, start, season = E.SEASONS.WINTER, end = dateFromNow(365) }) {
  return {
    _id: id,
    season,
    termStart: start,
    termEnd: end,
  };
}

test('Req 24 duplication accepts only an earlier Winter, Spring, or Summer source term', () => {
  const source = term({ id: new mongoose.Types.ObjectId(), start: dateFromNow(-90) });
  const target = term({ id: new mongoose.Types.ObjectId(), start: dateFromNow(-30), season: E.SEASONS.SPRING });
  assert.doesNotThrow(() => assertDuplicationTerms(source, target));
  assert.throws(
    () => assertDuplicationTerms(target, source),
    { status: 400, message: 'The source term must be earlier than the target term' },
  );
});

test('Req 24 duplication rejects copying a term into itself', () => {
  const same = term({ id: new mongoose.Types.ObjectId(), start: dateFromNow(-30) });
  assert.throws(
    () => assertDuplicationTerms(same, same),
    { status: 400, message: 'Source and target terms must be different' },
  );
});

function mockOfferingUsage(t, { schedules = [], templates = [], assigned = 0, pending = 0, ended = false } = {}) {
  const id = new mongoose.Types.ObjectId();
  const academicTerm = { ...term({ id, start: dateFromNow(-20), ...(ended ? { end: dateFromNow(-1) } : {}) }), name: 'Winter 2026/2027' };
  const offering = {
    _id: id,
    courseCode: 'CSEN 301',
    course: { code: 'CSEN 301', offeringSeasons: [E.SEASONS.WINTER], contactHours: { lecture: 2 } },
    term: academicTerm._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    instructors: [],
    eligibleGroups: [],
    toJSON() { return { term: this.term, status: this.status }; },
    async populate() { this.term = academicTerm; },
  };
  t.mock.method(CourseOffering, 'findById', () => ({ populate: async () => offering }));
  const query = (rows) => ({ select() { return this; }, populate() { return this; }, lean: async () => rows });
  t.mock.method(Section, 'find', (filter) => filter.term ? query([]) : Promise.resolve([]));
  t.mock.method(Section, 'aggregate', async () => [{ total: assigned }]);
  t.mock.method(Schedule, 'find', () => query(schedules));
  t.mock.method(ScheduleGroup, 'find', () => query(templates));
  t.mock.method(SlotChangeRequest, 'countDocuments', async () => pending);
  return id;
}

test('offering details distinguish editable draft usage from unpublish blockers', async (t) => {
  const id = mockOfferingUsage(t, {
    schedules: [{ studentId: 'draft-student', state: E.SCHEDULE_STATES.DRAFT }],
    templates: [{ label: 'Draft template', status: E.PUBLICATION_STATUS.DRAFT }],
  });
  const details = await getOfferingDetails(id);
  assert.deepEqual(details.deleteBlockers, ['used by 1 student schedule', 'used by 1 schedule template']);
  assert.deepEqual(details.unpublishBlockers, []);
});

test('offering details surface assigned seats, published templates and pending changes', async (t) => {
  const id = mockOfferingUsage(t, {
    assigned: 2,
    pending: 1,
    templates: [{ label: 'Published template', status: E.PUBLICATION_STATUS.PUBLISHED }],
  });
  const details = await getOfferingDetails(id);
  assert.match(details.deleteBlockers[0], /2 student seats are assigned/);
  assert.deepEqual(details.unpublishBlockers, [
    'used by 1 schedule template',
    '1 pending slot-change request refers to it',
    '2 student seats are still assigned',
  ]);
});

test('offering details explain that an ended term blocks both actions', async (t) => {
  const id = mockOfferingUsage(t, { ended: true });
  const details = await getOfferingDetails(id);
  assert.ok(details.termEnded);
  assert.deepEqual(details.deleteBlockers, ['Winter 2026/2027 has ended']);
  assert.deepEqual(details.unpublishBlockers, details.deleteBlockers);
  assert.equal(Schedule.find.mock.callCount(), 0);
});

test('changing a room records both meeting versions with the slot update', async (t) => {
  const id = mockOfferingUsage(t);
  const section = new Section({ offering: id, term: id, type: 'lecture', groupNumber: 1, capacity: 30,
    updatedAt: new Date('2026-12-05T09:00:00Z'), meetings: [{ day: 'MON', startMinute: 600, endMinute: 690, room: 'H1' }] });
  t.mock.method(AcademicTerm, 'findById', () => ({ select: async () => null }));
  t.mock.method(Section, 'findOne', async () => section);
  const write = t.mock.method(Section, 'findOneAndUpdate', async () => section);
  t.mock.method(CourseOffering, 'updateOne', async () => ({}));

  await updateSection(id, section._id, { meetings: [{ day: 'MON', startMinute: 600, endMinute: 690, room: 'H2' }] }, { _id: id });
  const [scope, update] = write.mock.calls[0].arguments;
  assert.equal(scope.updatedAt, section.updatedAt);
  assert.equal(update.$set.meetings[0].room, 'H2');
  const [change] = update.$push.meetingChanges.$each;
  assert.deepEqual(change.from, ['Mon 10:00-11:30 in H1']);
  assert.deepEqual(change.to, ['Mon 10:00-11:30 in H2']);
});
