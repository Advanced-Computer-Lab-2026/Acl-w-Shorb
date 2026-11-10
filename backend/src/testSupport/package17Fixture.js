import 'dotenv/config';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import models, { AcademicTerm, Course, CourseOffering, Instructor, Schedule, ScheduleActivity, Section, Staff, Student } from '../models/index.js';
import personSnapshot from '../utils/personSnapshot.js';

// Only opt-in tests/preview harnesses call this helper. Never uses the URI's existing database.
export async function package17Fixture() {
  if (!process.env.MONGO_URI) throw new Error('Configure MONGO_URI before running the opt-in package 17 checks');
  const dbName = `acl_pkg17_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  const cleanup = async () => {
    if (mongoose.connection.name !== dbName || !dbName.startsWith('acl_pkg17_')) throw new Error('Refusing to drop a non-test database');
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };
  try {
    await Promise.all([...new Set(Object.values(models))].map((model) => model.init()));
    const passwordHash = await bcrypt.hash('Package17test!', 10);
    const staff = await Staff.create([
      { fullName: 'Package 17 Coordinator', email: 'pkg17.coordinator@guc.edu.eg', role: 'coordinator', passwordHash },
      { fullName: 'Package 17 Administrator', email: 'pkg17.admin@guc.edu.eg', role: 'administrator', passwordHash },
      { fullName: 'Package 17 Advisor', email: 'pkg17.advisor@guc.edu.eg', role: 'advisor', passwordHash, advising: { isMember: true } },
    ]);
    const students = await Student.create([
      { fullName: 'Sara Hassan', email: 'pkg17.sara@student.guc.edu.eg', studentId: '64-12345', studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: staff[2]._id, passwordHash },
      { fullName: 'Omar Adel', email: 'pkg17.omar@student.guc.edu.eg', studentId: '64-12346', studentType: 'normal', major: 'CS', currentSemester: 5, passwordHash },
    ]);
    const termData = (year) => ({ academicYear: `${year}/${year + 1}`, season: 'winter', termStart: `${year}-08-25`, termEnd: `${year + 1}-02-01`, teachingStart: `${year}-09-01`, teachingEnd: `${year + 1}-01-15`, advisingDeadline: `${year}-09-10`, swapDeadline: `${year}-09-10` });
    const year = Math.max(2026, new Date().getUTCFullYear());
    const source = await AcademicTerm.create(termData(year - 1));
    const target = await AcademicTerm.create({ ...termData(year), isCurrent: true });
    const course = await Course.create({ code: 'MATH 501', name: 'Discrete Mathematics', creditHours: 2, contactHours: { lecture: 2 }, courseType: 'core', placements: [{ major: 'CS', semester: 5 }], offeringSeasons: ['winter'] });
    const doctor = await Instructor.create({ fullName: 'Dr. Salma Ahmed', email: 'pkg17.salma@guc.edu.eg', kind: 'doctor' });
    const instructor = { instructorId: doctor._id, fullName: doctor.fullName, email: doctor.email, kind: doctor.kind };
    const offering = await CourseOffering.create({ term: source._id, course: course._id, courseCode: course.code, instructors: [instructor], eligibleGroups: [{ major: 'CS', semester: 5 }], status: 'published', publishedAt: new Date() });
    const section = await Section.create({ term: source._id, course: course._id, offering: offering._id, type: 'lecture', groupNumber: 1, major: 'CS', semester: 5, studyGroup: 1, capacity: 40, assignedCount: 12, instructor, meetings: [{ day: 'SAT', startMinute: 600, endMinute: 690, room: 'C7.201' }] });
    const schedule = await Schedule.create({ student: students[0]._id, studentId: students[0].studentId, term: target._id, kind: 'advising', state: 'ready_for_review', createdBy: personSnapshot(staff[2]), validation: { isComplete: true } });
    return { dbName, cleanup, staff, students, source, target, course, offering, section, schedule, ScheduleActivity };
  } catch (error) { await cleanup(); throw error; }
}
