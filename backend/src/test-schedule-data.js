import mongoose from 'mongoose';
import 'dotenv/config';
import connectDB from './config/db.js';
import Schedule from './models/Schedule.js';
import Course from './models/Course.js';
import CourseOffering from './models/CourseOffering.js';
import Section from './models/Section.js';
import { User } from './models/User.js';
import AcademicTerm from './models/AcademicTerm.js';
import * as E from './constants/index.js';

/* ------------------------------------------------------------------ */
/* Schedule Configuration & Time Slot Definitions                     */
/* ------------------------------------------------------------------ */

const TIME_SLOTS = [
  { slot: 1, startMinute: 8 * 60 + 15,  endMinute: 10 * 60 },      // 08:15 - 10:00
  { slot: 2, startMinute: 10 * 60 + 15, endMinute: 12 * 60 },      // 10:15 - 12:00
  { slot: 3, startMinute: 12 * 60 + 15, endMinute: 14 * 60 },      // 12:15 - 14:00
  { slot: 4, startMinute: 14 * 60 + 15, endMinute: 16 * 60 },      // 14:15 - 16:00
  { slot: 5, startMinute: 16 * 60 + 15, endMinute: 18 * 60 },      // 16:15 - 18:00
];

const DAYS = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU'];

/**
 * Maps student semester numbers to typical course load sets.
 */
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

/**
 * Generates section parameters with time/day slots per component.
 */
function createSectionSpecs(course, groupIndex = 1) {
  const contact = course.contactHours || { lecture: 2, tutorial: 2, lab: 0 };
  const sections = [];
  const baseHash = course.code.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) + groupIndex;

  let dayIdx = baseHash % DAYS.length;
  let slotIdx = baseHash % 3;

  // Lecture Section
  if (contact.lecture > 0) {
    sections.push({
      type: E.COMPONENT_TYPES?.LECTURE || 'LECTURE',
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

  // Tutorial Section
  if (contact.tutorial > 0) {
    dayIdx = (dayIdx + 1) % DAYS.length;
    sections.push({
      type: E.COMPONENT_TYPES?.TUTORIAL || 'TUTORIAL',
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

  // Lab Section
  if (contact.lab > 0) {
    dayIdx = (dayIdx + 2) % DAYS.length;
    sections.push({
      type: E.COMPONENT_TYPES?.LAB || 'LAB',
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

/* ------------------------------------------------------------------ */
/* Main Test Data Creation Script                                     */
/* ------------------------------------------------------------------ */

async function createMultiSlotSchedules() {
  try {
    const conn = await connectDB();
    console.log(`Connected to database: ${conn.name}`);

    await Schedule.syncIndexes();
    console.log('Schedule indexes synced with schema.');

    // 1. CLEAR ALL EXISTING SCHEDULES TO PREVENT DUPLICATE KEY ERRORS
    console.log('Clearing all existing schedule documents...');
    await Schedule.deleteMany({});
    console.log('Schedule collection wiped clean.');

    // 2. Fetch current active term (or fall back to first available)
    let term = await AcademicTerm.findOne({ isCurrent: true });
    if (!term) term = await AcademicTerm.findOne();

    if (!term) {
      console.log('No AcademicTerm found. Please ensure terms exist in DB.');
      return;
    }
    console.log(`Using Term: ${term.name || term.academicYear}`);

    // 3. Helper function scoped to the whole script execution
    const buildItemsForGroup = async (targetCourseCodes, groupOffset) => {
      const scheduleItems = [];

      for (const code of targetCourseCodes) {
        const course = await Course.findOne({ code });
        if (!course) continue;

        // Find or create Course Offering
        let offering = await CourseOffering.findOne({
          term: term._id,
          course: course._id,
        });

        if (!offering) {
          offering = await CourseOffering.create({
            term: term._id,
            course: course._id,
            courseCode: course.code,
            instructors: [{ fullName: 'Dr. Test Professor', email: 'prof@guc.edu.eg' }],
            status: E.PUBLICATION_STATUS?.PUBLISHED || 'PUBLISHED',
          });
        }

        // Generate section groups (e.g. group 1, group 2)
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

          if (spec.type === (E.COMPONENT_TYPES?.LECTURE || 'LECTURE')) {
            sectionRefIds.lecture = section._id;
          } else if (spec.type === (E.COMPONENT_TYPES?.TUTORIAL || 'TUTORIAL')) {
            sectionRefIds.tutorial = section._id;
          } else if (spec.type === (E.COMPONENT_TYPES?.LAB || 'LAB')) {
            sectionRefIds.lab = section._id;
          }
        }

        scheduleItems.push({
          course: course._id,
          courseCode: course.code,
          creditHours: course.creditHours,
          offering: offering._id,
          sections: sectionRefIds,
          source: E.SCHEDULE_ITEM_SOURCES?.TEMPLATE || 'TEMPLATE',
          isMandatory: true,
          state: E.SCHEDULE_ITEM_STATES?.ACTIVE || 'ACTIVE',
        });
      }

      return scheduleItems;
    };

    // 4. Fetch all student users from DB
    const students = await User.find({ role: { $in: ['student', 'STUDENT'] } });
    if (students.length === 0) {
      console.log('No students found in DB.');
      return;
    }
    console.log(`Found ${students.length} students. Re-entering schedule data...`);

    let studentsProcessed = 0;

    for (const student of students) {
      const semester = student.currentSemester || 7;
      const targetCourseCodes = SEMESTER_COURSES[semester] || SEMESTER_COURSES[7];

      const isAdvisingStudent =
        student.studentType === 'advising' ||
        student.isAdvising === true ||
        Boolean(student.advisingReasons?.length);

      // Primary active items (Group 1)
      const primaryItems = await buildItemsForGroup(targetCourseCodes, 1);

      // Create EXACTLY ONE document per student per term to satisfy { student: 1, term: 1 } unique index
      const scheduleData = {
        student: student._id,
        studentId: student.studentId || 'S12345',
        term: term._id,
        kind: 'standard',
        state: E.SCHEDULE_STATES?.PROCESSED || 'PROCESSED',
        processedAt: new Date(),
        items: primaryItems,
      };

      // If student is an advising student, populate version history embedded inside the single document
      if (isAdvisingStudent) {
        const reviewReadyItems = await buildItemsForGroup(targetCourseCodes, 2);
        const draftItems = await buildItemsForGroup(targetCourseCodes, 3);

        scheduleData.versions = [
          {
            state: E.SCHEDULE_STATES?.PROCESSED || 'PROCESSED',
            items: primaryItems,
            createdAt: new Date(),
          },
          {
            state: E.SCHEDULE_STATES?.READY_FOR_REVIEW || 'READY_FOR_REVIEW',
            items: reviewReadyItems,
            createdAt: new Date(Date.now() - 3600000), // 1 hour ago
          },
          {
            state: E.SCHEDULE_STATES?.DRAFT || 'DRAFT',
            items: draftItems,
            createdAt: new Date(Date.now() - 7200000), // 2 hours ago
          },
        ];
      }

      await Schedule.create(scheduleData);

      studentsProcessed++;
      console.log(
        `[${studentsProcessed}/${students.length}] Successfully re-entered schedule for ${student.fullName} (Advising: ${isAdvisingStudent})`
      );
    }

    /* ------------------------------------------------------------------ */
    /* Manual Add: Add a Draft Schedule Document for "Ahmed Khaled"       */
    /* ------------------------------------------------------------------ */

    const targetStudentName = 'Ahmed Khaled';
    const targetStudent = await User.findOne({
      fullName: { $regex: new RegExp(`^${targetStudentName}$`, 'i') },
    });

    if (targetStudent) {
      // Avoid creating a duplicate draft if the script is run twice
      const existingDraft = await Schedule.findOne({
        student: targetStudent._id,
        term: term._id,
        kind: 'draft',
      });

      if (existingDraft) {
        console.log(
          `\nDraft schedule already exists for ${targetStudent.fullName}. Skipping creation.`
        );
      } else {
        const semester = targetStudent.currentSemester || 7;
        const targetCourseCodes = SEMESTER_COURSES[semester] || SEMESTER_COURSES[7];

        // Build a custom set of items for the draft (Group Offset 4 = L04, T04, B04)
        const draftItems = await buildItemsForGroup(targetCourseCodes, 4);

        // Create a SEPARATE Schedule document for the draft
        await Schedule.create({
          student: targetStudent._id,
          studentId: targetStudent.studentId || 'S12345',
          term: term._id,
          kind: 'advising',                                        // <-- distinct from 'standard'
          state: E.SCHEDULE_STATES?.DRAFT || 'draft',
          processedAt: new Date(),
          items: draftItems,
        });

        console.log(
          `\nSuccessfully added a new DRAFT schedule document for ${targetStudent.fullName} (${targetStudent.studentId})!`
        );
      }
    } else {
      console.log(`\nTarget student "${targetStudentName}" not found in DB.`);
    }

    console.log('\nAll schedule entries cleared and re-entered successfully!');
    console.log(
      'Expected result: 1 "standard" schedule per student + 1 "draft" schedule for Ahmed Khaled.'
    );
  } catch (error) {
    console.error('Error creating schedule test data:', error);
  } finally {
    await mongoose.disconnect();
  }
}

createMultiSlotSchedules();