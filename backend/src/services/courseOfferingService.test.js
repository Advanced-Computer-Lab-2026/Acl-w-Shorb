import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { CourseOffering } from '../models/index.js';
import { assertDuplicationTerms, resolveSectionInstructor } from './courseOfferingService.js';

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
