import 'dotenv/config';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, Course, CourseOffering, Section } from '../models/index.js';
import { duplicateOfferings, previewDuplicateOfferings, setPublished } from './courseOfferingService.js';
import { getTemplateCourses } from './scheduleGroupService.js';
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
let secondSourceOffering;
const additionalSections = [];

let generatedBaseYear = 5000 + Math.floor(Math.random() * 3000);
const generatedYear = (offset = 0) => {
  const year = generatedBaseYear + offset;
  return `${year}/${year + 1}`;
};
let courseNumber = 7000 + Math.floor(Math.random() * 3000);
const generatedCode = () => `CSEN ${courseNumber++}`;
const instructor = {
  instructorId: new mongoose.Types.ObjectId(),
  kind: E.INSTRUCTOR_KINDS.DOCTOR,
  fullName: `Duplication Doctor ${RUN}`,
  email: `duplication-doctor-${RUN}@guc.edu.eg`,
};
const assistant = {
  instructorId: new mongoose.Types.ObjectId(),
  kind: E.INSTRUCTOR_KINDS.TA,
  fullName: `Duplication TA ${RUN}`,
  email: `duplication-ta-${RUN}@guc.edu.eg`,
};
const eligibleGroup = { major: E.MAJORS.CS, semester: 5 };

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

async function makeUniqueCourse(nameSuffix) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      return await makeCourse(generatedCode(), nameSuffix);
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw new Error('Could not create a unique integration-test course code');
}

before(async () => {
  await connectDb();
  sourceTerm = await makeUniqueTerm(E.SEASONS.WINTER, 0);
  targetTerm = await makeUniqueTerm(E.SEASONS.SPRING, 1);
  sourceCourse = await makeUniqueCourse(1);
  targetCourse = await makeUniqueCourse(2);
  sourceOffering = await makeOffering(sourceTerm, sourceCourse);
  targetOffering = await makeOffering(targetTerm, targetCourse);
  await Course.updateOne({ _id: sourceCourse._id }, {
    $set: { contactHours: { lecture: 2, tutorial: 2, lab: 2 }, offeringSeasons: [E.SEASONS.WINTER, E.SEASONS.SPRING] },
  });
  await CourseOffering.updateOne({ _id: sourceOffering._id }, {
    $set: { instructors: [instructor, assistant], eligibleGroups: [eligibleGroup] },
  });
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
  for (const [index, type] of [E.COMPONENT_TYPES.TUTORIAL, E.COMPONENT_TYPES.LAB].entries()) {
    const section = await makeSection({
      offering: sourceOffering, term: sourceTerm, course: sourceCourse, type,
      day: E.TEACHING_DAYS[index + 1], startMinute: E.TEACHING_HOURS.START,
      endMinute: E.TEACHING_HOURS.START + 45, room: `DUP-${type}-${RUN}`, capacity: 15 + index,
    });
    await Section.updateOne({ _id: section._id }, {
      $set: { instructor: assistant, ...eligibleGroup, studyGroup: 2 },
    });
    additionalSections.push(section);
  }
  const secondSourceCourse = await makeUniqueCourse(3);
  secondSourceOffering = await makeOffering(sourceTerm, secondSourceCourse);
  await CourseOffering.updateOne({ _id: secondSourceOffering._id }, { $set: { instructors: [instructor] } });
  await makeSection({
    offering: secondSourceOffering,
    term: sourceTerm,
    course: secondSourceCourse,
    day: sourceSection.meetings[0].day,
    startMinute: sourceSection.meetings[0].startMinute,
    endMinute: sourceSection.meetings[0].endMinute,
    room: sourceSection.meetings[0].room,
  });
  await makeOffering(sourceTerm, targetCourse);
  await CourseOffering.updateOne({ _id: sourceOffering._id }, {
    $set: { status: E.PUBLICATION_STATUS.PUBLISHED, publishedAt: new Date() },
  });
  await Section.updateOne({ _id: sourceSection._id }, { $set: { assignedCount: 1 } });
});

after(async () => {
  if (mongoose.connection.readyState === 1 && targetTerm) {
    const copies = await CourseOffering.find({ term: targetTerm._id, duplicatedFrom: { $ne: null } }).select('_id');
    const copyIds = copies.map((offering) => offering._id);
    await Section.deleteMany({ offering: { $in: copyIds } });
    await CourseOffering.deleteMany({ _id: { $in: copyIds } });
    await Section.updateOne({ _id: sourceSection?._id }, { $set: { assignedCount: 0 } });
  }
  await cleanupFixtures();
  await disconnectDb();
});

test('Req 24 flags both copies, skips existing offerings, and resets capacity on drafts', async () => {
  const params = { sourceTerm: sourceTerm._id, targetTerm: targetTerm._id };
  const preview = await previewDuplicateOfferings(params);
  assert.equal(preview.counts.conflicts, 2);
  assert.equal(preview.counts.skipped, 1);
  for (const [source, other] of [[sourceOffering, secondSourceOffering], [secondSourceOffering, sourceOffering]]) {
    const item = preview.offerings.find((row) => String(row.sourceOfferingId) === String(source._id));
    assert.ok(item.conflicts.some((flag) => String(flag.conflictingOfferingId) === String(other._id)));
  }
  const user = { _id: new mongoose.Types.ObjectId() };
  const results = await Promise.all([duplicateOfferings(params, user), duplicateOfferings(params, user)]);
  assert.deepEqual(results.map((result) => result.counts.copied).sort(), [0, 2]);
  assert.deepEqual(results.map((result) => result.counts.skipped).sort(), [1, 3]);
  const copied = await CourseOffering.findOne({ term: targetTerm._id, course: sourceCourse._id });
  assert.ok(copied);
  assert.equal(copied.status, E.PUBLICATION_STATUS.DRAFT);
  assert.equal(copied.publishedAt, undefined);
  assert.ok(copied.conflictFlags.some((flag) => flag.type === 'room'));
  assert.ok(copied.conflictFlags.some((flag) => flag.type === 'instructor'));
  assert.deepEqual(copied.instructors.map((person) => person.email), [instructor.email, assistant.email]);
  assert.deepEqual(copied.eligibleGroups.toObject(), [eligibleGroup]);
  const sections = await Section.find({ offering: copied._id });
  assert.equal(sections.length, 3);
  for (const source of [sourceSection, ...additionalSections]) {
    const section = sections.find((slot) => slot.type === source.type);
    assert.equal(section.capacity, source.capacity);
    assert.equal(section.remainingCapacity, source.capacity);
    assert.equal(section.assignedCount, 0);
    assert.deepEqual(section.meetings.toObject(), source.meetings.toObject());
    if (section.type !== E.COMPONENT_TYPES.LECTURE) {
      assert.equal(section.instructor.email, assistant.email);
      assert.equal(section.studyGroup, 2);
    }
  }
  assert.equal(await CourseOffering.countDocuments({ term: targetTerm._id, course: targetCourse._id }), 1);
  const templateCourses = () => getTemplateCourses(targetTerm._id, eligibleGroup.major, eligibleGroup.semester);
  assert.equal((await templateCourses()).length, 0);
  await assert.rejects(setPublished(copied._id, true, user), { status: 409 });
  const lecture = sections.find((slot) => slot.type === E.COMPONENT_TYPES.LECTURE);
  await Section.updateOne({ _id: lecture._id }, {
    $set: { 'meetings.0.startMinute': E.TEACHING_HOURS.START + 45, 'meetings.0.endMinute': E.TEACHING_HOURS.START + 90 },
  });
  await setPublished(copied._id, true, user);
  assert.equal(String((await templateCourses())[0].offering._id), String(copied._id));
});
