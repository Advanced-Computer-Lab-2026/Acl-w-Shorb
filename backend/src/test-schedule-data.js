import mongoose from 'mongoose';
import 'dotenv/config';
import connectDB from './config/db.js';
import Schedule from './models/Schedule.js';
import Course from './models/Course.js';
import CourseOffering from './models/CourseOffering.js';
import Section from './models/Section.js';
import {User} from './models/User.js';
import AcademicTerm from './models/AcademicTerm.js';
import * as E from './constants/index.js';

async function createTestData() {
  try {
    const conn = await connectDB();
    console.log(`Connected to database: ${conn.name}`);

    // 1. Find or Create a Student
    let student = await User.findOne({ role: E.ROLES.STUDENT });
    if (!student) {
      console.log('No student found, creating a test student...');
      student = await User.create({
        fullName: 'Test Student',
        email: 'test.student@guc.edu.eg',
        passwordHash: 'dummy_hash', // Not used for this test
        role: E.ROLES.STUDENT,
        studentType: E.STUDENT_TYPES.NORMAL,
        faculty: E.FACULTIES.MET,
        isActive: true,
      });
    }
    console.log(`Using Student: ${student.fullName} (${student._id})`);

    // 2. Find or Create a Term
    let term = await AcademicTerm.findOne();
    if (!term) {
      console.log('No term found, creating a test term...');
      term = await AcademicTerm.create({
        name: 'Fall 2026',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-01-15'),
      });
    }
    console.log(`Using Term: ${term.name}`);

    // 3. Find or Create a Course
    let course = await Course.findOne({ code: 'CSEN 701' });
    if (!course) {
      console.log('Creating Course CSEN 701...');
      course = await Course.create({
        code: 'CSEN 701',
        name: 'Introduction to Computing',
        creditHours: 3,
        courseType: E.COURSE_TYPES.CORE,
        faculty: E.FACULTIES.MET,
        offeringSeasons: ['FALL'],
        contactHours: { lecture: 2, tutorial: 2, lab: 0 }
      });
    }

    // 4. Find or Create a Course Offering
    let offering = await CourseOffering.findOne({
      term: term._id,
      course: course._id,
    });

    if (!offering) {
      console.log('Creating Course Offering...');
      offering = await CourseOffering.create({
        term: term._id,
        course: course._id,
        courseCode: course.code,
        instructors: [
          { fullName: 'Dr. Test Professor', email: 'prof@guc.edu.eg' }
        ],
        status: E.PUBLICATION_STATUS.PUBLISHED
      });
    }

    // 5. Find or Create Sections (Lecture and Tutorial)
    let lectureSection = await Section.findOne({
      offering: offering._id,
      type: E.COMPONENT_TYPES.LECTURE,
      groupNumber: 1,
    });

    if (!lectureSection) {
      console.log('Creating Lecture Section...');
      lectureSection = await Section.create({
        offering: offering._id,
        term: term._id,
        course: course._id,
        type: E.COMPONENT_TYPES.LECTURE,
        groupNumber: 1,
        label: 'L01',
        capacity: 100,
        meetings: [
          {
            day: 'MON',
            startMinute: 10 * 60,
            endMinute: 12 * 60,
            room: 'Room 101'
          }
        ],
        instructor: { fullName: 'Dr. Test Professor' }
      });
    }

    let tutorialSection = await Section.findOne({
      offering: offering._id,
      type: E.COMPONENT_TYPES.TUTORIAL,
      groupNumber: 7,
    });

    if (!tutorialSection) {
      console.log('Creating Tutorial Section...');
      tutorialSection = await Section.create({
        offering: offering._id,
        term: term._id,
        course: course._id,
        type: E.COMPONENT_TYPES.TUTORIAL,
        groupNumber: 7,
        label: 'T07',
        capacity: 30,
        meetings: [
          {
            day: 'WED',
            startMinute: 8 * 60,
            endMinute: 10 * 60,
            room: 'Lab 202'
          }
        ],
        instructor: { fullName: 'TA Test' }
      });
    }

    // 6. Create the Schedule
    // First, remove any existing schedule for this student to avoid duplicates
    await Schedule.deleteOne({ student: student._id });

    await Schedule.create({
      student: student._id,
      studentId: 'S12345',
      term: term._id,
      kind: 'standard',
      state: E.SCHEDULE_STATES.PROCESSED,
      items: [
        {
          course: course._id,
          courseCode: course.code,
          creditHours: course.creditHours,
          offering: offering._id,
          sections: {
            lecture: lectureSection._id,
            tutorial: tutorialSection._id,
            lab: null
          },
          source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
          isMandatory: true,
          state: E.SCHEDULE_ITEM_STATES.ACTIVE
        }
      ]
    });

    console.log('Successfully created test schedule data!');
    console.log('Login as the test student to view your schedule at /student/schedule');

  } catch (error) {
    console.error('Error creating test data:', error);
  } finally {
    await mongoose.disconnect();
  }
}

createTestData();
