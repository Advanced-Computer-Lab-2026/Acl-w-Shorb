import test from 'node:test';
import assert from 'node:assert/strict';
import { CourseOffering } from '../models/index.js';
import { resolveSectionInstructor } from './courseOfferingService.js';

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
