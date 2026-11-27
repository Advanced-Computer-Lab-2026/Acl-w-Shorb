import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdvisingProfile } from './advisingProfileService.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, ExtraHoursRequest,
  MandatoryCourseRemovalRequest, Program, Schedule, Setting, SlotChangeRequest, Student,
} from '../models/index.js';

const studentId = '000000000000000000000001';
const termId = '000000000000000000000002';
function query(value) {
  return {
    select() { return this; }, populate() { return this; }, session() { return this; }, sort() { return this; },
    distinct() { return this; }, // Course.find(...).distinct(...) (bachelor project ids)
    lean: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

for (const [decision, settlement, expectedStatus, expectedStep, pending] of [
  ['pending', 'not_applicable', 'pending_approval', 'extra_hours_decision', true],
  ['approved', 'awaiting_payment_choice', 'awaiting_payment_choice', 'student_payment_choice', true],
  ['approved', 'deferred_to_next_installment', 'deferred_to_next_installment', 'advisor_build_draft', false],
  ['approved', 'paid', 'draft', 'advisor_build_draft', false],
  ['rejected', 'not_applicable', 'draft', 'advisor_build_draft', false],
]) {
  test(`R59 profile reflects extra-hours ${decision}/${settlement}`, async (t) => {
    const student = { _id: studentId, studentType: 'advising', major: 'CS', currentSemester: 5, gpa: 2.0, academicStanding: 'good' };
    const term = { _id: termId, name: 'Winter', season: 'winter', academicYear: '2026/2027', isBeforeAdvisingDeadline: () => true };
    const schedule = { _id: 'schedule', state: 'draft', revision: 1, items: [], credit: {}, toObject() { return this; } };
    t.mock.method(Student, 'findById', () => query(student));
    t.mock.method(AcademicTerm, 'findOne', () => query(term));
    t.mock.method(Setting, 'find', () => query([]));
    t.mock.method(CourseAttempt, 'find', () => query([]));
    t.mock.method(MandatoryCourseRemovalRequest, 'distinct', () => query([]));
    t.mock.method(MandatoryCourseRemovalRequest, 'find', () => query([]));
    t.mock.method(Schedule, 'findOne', () => query(schedule));
    t.mock.method(CourseOffering, 'find', () => query([]));
    t.mock.method(Program, 'findOne', () => query(null));
    t.mock.method(Course, 'find', () => query([]));
    t.mock.method(SlotChangeRequest, 'exists', async () => false);
    t.mock.method(ExtraHoursRequest, 'find', (filter) => {
      assert.deepEqual(filter, { student: studentId, term: termId });
      return query([{ _id: 'request', student: studentId, decision: { status: decision }, settlement: { status: settlement } }]);
    });
    const profile = await getAdvisingProfile({ role: 'coordinator' }, studentId);
    assert.equal(profile.scheduleStatus.status, expectedStatus);
    assert.equal(profile.scheduleStatus.blockingStep, expectedStep);
    assert.equal(profile.scheduleStatus.pendingRequestTypes.includes('extra_hours'), pending);
  });
}
