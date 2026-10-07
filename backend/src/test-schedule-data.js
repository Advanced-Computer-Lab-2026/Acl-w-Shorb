import mongoose from 'mongoose';
import 'dotenv/config';
import connectDB from './config/db.js'; // Ensure path goes up one level if file is in src/
import Schedule from './models/Schedule.js';
import ScheduleGroup from './models/ScheduleGroup.js';
import Course from './models/Course.js';
import CourseOffering from './models/CourseOffering.js';
import Section from './models/Section.js';
import { User , Student } from './models/User.js';
import AcademicTerm from './models/AcademicTerm.js';
import * as E from './constants/index.js';

const TIME_SLOTS = [
  { slot: 1, startMinute: 8 * 60 + 15,  endMinute: 10 * 60 },
  { slot: 2, startMinute: 10 * 60 + 15, endMinute: 12 * 60 },
  { slot: 3, startMinute: 12 * 60 + 15, endMinute: 14 * 60 },
  { slot: 4, startMinute: 14 * 60 + 15, endMinute: 16 * 60 },
  { slot: 5, startMinute: 16 * 60 + 15, endMinute: 18 * 60 },
];

const DAYS = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU'];

const SEMESTER_COURSES = {
  1: ['CSEN 102', 'MATH 103', 'CHEMt 102', 'CHEMp 102', 'PHYS 101', 'EDPT 201'],
  2: ['MATH 203', 'PHYS 202', 'CSEN 202', 'ENGD 301', 'ELCT 201'],
  3: ['MATH 301', 'PHYSt 301', 'PHYSp 301', 'ELCT 301', 'CSEN 301'],
  4: ['MATH 401', 'CSEN 403', 'CSIS 402', 'CSEN 401', 'ELCT 401', 'COMM 401'],
  5: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'CSEN 502'],
  6: ['CSEN 601', 'CSEN 602', 'DMET 602', 'CSEN 603', 'CSEN 604', 'MNGT 601'],
  7: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  8: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  9: ['DMET 901', 'CSEN 901', 'CSEN 903', 'CSEN 905', 'CSEN 907'],
  10: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001', 'CSEN 905'],
};

function createSectionSpecs(course, groupIndex = 1) {
  const contact = course.contactHours || { lecture: 2, tutorial: 2, lab: 0 };
  const sections = [];
  const baseHash = course.code.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) + groupIndex;

  let dayIdx = baseHash % DAYS.length;
  let slotIdx = baseHash % 3;

  if (contact.lecture > 0) {
    sections.push({
      type: E.COMPONENT_TYPES?.LECTURE || 'lecture',
      groupNumber: groupIndex,
      label: `L0${groupIndex}`,
      capacity: 150,
      meetings: [{
        day: DAYS[dayIdx],
        startMinute: TIME_SLOTS[slotIdx].startMinute,
        endMinute: TIME_SLOTS[slotIdx].endMinute,
        room: `H${(baseHash % 12) + 1}`,
      }],
    });
    slotIdx = (slotIdx + 1) % TIME_SLOTS.length;
  }

  if (contact.tutorial > 0) {
    dayIdx = (dayIdx + 1) % DAYS.length;
    sections.push({
      type: E.COMPONENT_TYPES?.TUTORIAL || 'tutorial',
      groupNumber: groupIndex,
      label: `T0${groupIndex}`,
      capacity: 30,
      meetings: [{
        day: DAYS[dayIdx],
        startMinute: TIME_SLOTS[slotIdx].startMinute,
        endMinute: TIME_SLOTS[slotIdx].endMinute,
        room: `C${(baseHash % 5) + 1}.${(baseHash % 300) + 100}`,
      }],
    });
    slotIdx = (slotIdx + 1) % TIME_SLOTS.length;
  }

  if (contact.lab > 0) {
    dayIdx = (dayIdx + 2) % DAYS.length;
    sections.push({
      type: E.COMPONENT_TYPES?.LAB || 'lab',
      groupNumber: groupIndex,
      label: `B0${groupIndex}`,
      capacity: 25,
      meetings: [{
        day: DAYS[dayIdx],
        startMinute: TIME_SLOTS[slotIdx].startMinute,
        endMinute: TIME_SLOTS[slotIdx].endMinute,
        room: `Lab B${(baseHash % 4) + 1}.${(baseHash % 100) + 200}`,
      }],
    });
  }

  return sections;
}

async function seedNormalStudentSchedulesWithGroups() {
  try {
    const conn = await connectDB();
    console.log(`Connected to database: ${conn.name}`);

    try { await Schedule.collection.dropIndex('student_1_term_1'); } catch (e) {}

    await Schedule.syncIndexes();
    await ScheduleGroup.syncIndexes();

    let term = await AcademicTerm.findOne({ isCurrent: true });
    if (!term) term = await AcademicTerm.findOne();
    if (!term) {
      console.log('No AcademicTerm found.');
      return;
    }

    console.log('Wiping existing Schedule and ScheduleGroup collections...');
    await Schedule.deleteMany({});
    await ScheduleGroup.deleteMany({});

    const buildItemsForGroup = async (targetCourseCodes, groupOffset) => {
      const scheduleItems = [];

      for (const code of targetCourseCodes) {
        let course = await Course.findOne({ code });
        if (!course) {
          course = await Course.create({
            code,
            name: `${code} Course`,
            creditHours: 3,
            contactHours: { lecture: 2, tutorial: 2, lab: 0 },
            courseType: E.COURSE_TYPES?.CORE || 'core',
            offeringSeasons: [E.SEASONS?.WINTER || 'winter'],
          });
        }

        let offering = await CourseOffering.findOne({ term: term._id, course: course._id });
        if (!offering) {
          offering = await CourseOffering.create({
            term: term._id,
            course: course._id,
            courseCode: course.code,
            instructors: [{ fullName: 'Dr. Test Professor', email: 'prof@guc.edu.eg' }],
            status: E.PUBLICATION_STATUS?.PUBLISHED || 'published',
          });
        }

        const sectionSpecs = createSectionSpecs(course, groupOffset);
        const sectionRefIds = { lecture: null, tutorial: null, lab: null };

        for (const spec of sectionSpecs) {
          let section = await Section.findOne({
            offering: offering._id,
            type: spec.type,
            groupNumber: spec.groupNumber,
          });

          if (!section) {
            section = await Section.create({
              offering: offering._id,
              term: term._id,
              course: course._id,
              type: spec.type,
              groupNumber: spec.groupNumber,
              label: spec.label,
              capacity: spec.capacity,
              meetings: spec.meetings,
            });
          }

          if (spec.type === (E.COMPONENT_TYPES?.LECTURE || 'lecture')) sectionRefIds.lecture = section._id;
          else if (spec.type === (E.COMPONENT_TYPES?.TUTORIAL || 'tutorial')) sectionRefIds.tutorial = section._id;
          else if (spec.type === (E.COMPONENT_TYPES?.LAB || 'lab')) sectionRefIds.lab = section._id;
        }

        scheduleItems.push({
          course: course._id,
          courseCode: course.code,
          creditHours: course.creditHours,
          offering: offering._id,
          sections: sectionRefIds,
          source: E.SCHEDULE_ITEM_SOURCES?.TEMPLATE || 'template',
          isMandatory: true,
          state: E.SCHEDULE_ITEM_STATES?.ACTIVE || 'active',
        });
      }

      return scheduleItems;
    };

    const mapToEntries = (items) => items.map(i => ({
      course: i.course,
      courseCode: i.courseCode,
      offering: i.offering,
      sections: i.sections,
    }));

    // Cache created groups by "MAJOR_SEMESTER_GROUPNUM" to avoid re-creating
    const groupCache = new Map();

    const getOrCreateGroup = async (major, semester, groupNumber, courseCodes) => {
      const key = `${major}_${semester}_${groupNumber}`;
      if (groupCache.has(key)) return groupCache.get(key);

      let group = await ScheduleGroup.findOne({ term: term._id, major, semester, groupNumber });
      if (!group) {
        const items = await buildItemsForGroup(courseCodes, groupNumber);
        group = await ScheduleGroup.create({
          term: term._id,
          major,
          semester,
          groupNumber,
          label: `${major} ${semester} - Group ${groupNumber}`,
          status: E.PUBLICATION_STATUS?.PUBLISHED || 'published',
          entries: mapToEntries(items),
        });
      }

      groupCache.set(key, group);
      return group;
    };

    // Process all normal students in DB
    const students = await User.find({
      role: { $in: [E.ROLES?.STUDENT || 'student', 'STUDENT'] },
      studentType: E.STUDENT_TYPES?.NORMAL || 'normal',
    });

    console.log(`Creating groups and schedules for ${students.length} normal student(s)...`);

    for (const student of students) {
      const major = student.major || E.MAJORS?.CS || 'CS';
      const semester = student.currentSemester || 5;
      const courseCodes = SEMESTER_COURSES[semester] || SEMESTER_COURSES[5];

      // 1. Assign student to Group 1
      const group1 = await getOrCreateGroup(major, semester, 1, courseCodes);
      
      // 2. Pre-create Group 2 for Swapping (same courses, different time slots)
      await getOrCreateGroup(major, semester, 2, courseCodes);

      // Build items for the student's schedule
      const primaryItems = await buildItemsForGroup(courseCodes, 1);

      // Create Schedule with standardGroup reference properly set!
      await Schedule.create({
        student: student._id,
        studentId: student.studentId || 'S12345',
        term: term._id,
        kind: E.SCHEDULE_KINDS?.STANDARD || 'standard',
        standardGroup: group1._id, // ✅ FIXED: Linked to the assigned ScheduleGroup!
        state: E.SCHEDULE_STATES?.PROCESSED || 'processed',
        processedAt: new Date(),
        items: primaryItems,
      });

      // Update User workflow
      await Student.updateOne(
        { _id: student._id },
        {
          $set: {
            "workflow.term": term._id,
            "workflow.status": E.WORKFLOW_STATUS?.SCHEDULE_ASSIGNED || 'schedule_assigned',
          },
        }
      );

      console.log(`Assigned ${student.fullName} (${student.studentId}) -> Group 1 (${group1._id})`);
    }

    console.log('\nSeeding completed successfully!');
    console.log('Every normal student now has:');
    console.log('1. A populated `standardGroup` ID on their Schedule document');
    console.log('2. A valid ScheduleGroup #1 assigned as their current schedule');
    console.log('3. A valid ScheduleGroup #2 available in GET /api/swaps/swap-destinations');

  } catch (err) {
    console.error('Seeding Error:', err);
  } finally {
    await mongoose.disconnect();
  }
}

seedNormalStudentSchedulesWithGroups();