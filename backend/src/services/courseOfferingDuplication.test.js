import 'dotenv/config';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, CourseOffering, Section } from '../models/index.js';
import { duplicateOfferings } from './courseOfferingService.js';
import {
  connectDb, disconnectDb, cleanupFixtures, makeTerm, makeCourse, makeOffering, makeSection, RUN,
} from '../controllers/swapRequestTestUtils.js';

let sourceTerm;
let targetTerm;
let sourceCourse;
let targetCourse;
let sourceOffering;
let sourceSection;
let targetOffering;
let targetSection;

let generatedBaseYear = 5000 + Math.floor(Math.random() * 3000);
const generatedYear = (offset = 0) => {
  const year = generatedBaseYear + offset;
  return `${year}/${year + 1}`;
};
let courseNumber = 100;
const generatedCode = () => `CSEN ${courseNumber++}`;
const instructor = {
  instructorId: new mongoose.Types.ObjectId(),
  kind: E.INSTRUCTOR_KINDS.DOCTOR,
  fullName: `Duplication Doctor ${RUN}`,
  email: `duplication-doctor-${RUN}@guc.edu.eg`,
};

async function makeUniqueTerm(season, offset) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await makeTerm({ academicYear: generatedYear(offset), season, isCurrent: false });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      generatedBaseYear += 2;
    }
  }
  throw new Error('Could not create a unique integration-test academic term');
}

before(async () => {
  await connectDb();
  sourceTerm = await makeUniqueTerm(E.SEASONS.WINTER, 0);
  targetTerm = await makeUniqueTerm(E.SEASONS.SPRING, 1);
  sourceCourse = await makeCourse(generatedCode(), 1);
  targetCourse = await makeCourse(generatedCode(), 2);
  sourceOffering = await makeOffering(sourceTerm, sourceCourse);
  targetOffering = await makeOffering(targetTerm, targetCourse);
  await CourseOffering.updateOne({ _id: sourceOffering._id }, { $set: { instructors: [instructor] } });
  await CourseOffering.updateOne({ _id: targetOffering._id }, { $set: { instructors: [instructor] } });
  sourceSection = await makeSection({
    offering: sourceOffering,
    term: sourceTerm,
    course: sourceCourse,
    day: E.TEACHING_DAYS[0],
    startMinute: E.TEACHING_HOURS.START,
    endMinute: E.TEACHING_HOURS.START + 45,
    room: `DUP-${RUN}`,
  });
  targetSection = await makeSection({
    offering: targetOffering,
    term: targetTerm,
    course: targetCourse,
    day: E.TEACHING_DAYS[0],
    startMinute: E.TEACHING_HOURS.START,
    endMinute: E.TEACHING_HOURS.START + 45,
    room: sourceSection.meetings[0].room,
  });
  await Section.updateOne({ _id: sourceSection._id }, { $set: { instructor } });
  await Section.updateOne({ _id: targetSection._id }, { $set: { instructor } });
});

after(async () => {
  await cleanupFixtures();
  await disconnectDb();
});

test('Req 24 persists room and instructor conflict flags on the copied offering', async () => {
  const result = await duplicateOfferings({
    sourceTerm: sourceTerm._id,
    targetTerm: targetTerm._id,
  }, { _id: new mongoose.Types.ObjectId() });
  const copied = await CourseOffering.findOne({ term: targetTerm._id, course: sourceCourse._id });

  assert.equal(result.counts.copied, 1);
  assert.equal(result.counts.conflicts, 1);
  assert.ok(copied);
  assert.ok(copied.conflictFlags.some((flag) => flag.type === 'room'));
  assert.ok(copied.conflictFlags.some((flag) => flag.type === 'instructor'));
});
