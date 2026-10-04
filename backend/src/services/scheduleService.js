import Schedule from '../models/Schedule.js';
import ScheduleGroup from '../models/ScheduleGroup.js';
import { CourseAttempt } from '../models/AcademicRecord.js';
import { Student } from '../models/User.js'; // Adjust path
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';

// Helper to recreate the courseSignature
export const buildCourseSignature = (codes) => [...codes].sort().join('|');

// Helper to map DB items/entries to the flat 'events' array for the UI grid
export const mapToGridEvents = (list = []) => {
  const events = [];
  for (const item of list) {
    const course = item.course;
    const offering = item.offering;
    const creditHours = item.creditHours || course?.creditHours;

    const processSection = (section, type) => {
      if (!section || !section.meetings || !Array.isArray(section.meetings)) return;
      
      section.meetings.forEach(meeting => {
        events.push({
          courseCode: course?.code,
          courseName: course?.name,
          type: type,
          slotLabel: section.label || `Group ${section.groupNumber}`,
          startTime: meeting.startTime,
          endTime: meeting.endTime,
          day: meeting.day,
          room: meeting.room,
          creditHours: creditHours,
          instructors: offering?.instructors || [],
          sectionInstructor: section.instructor ? {
            fullName: section.instructor.fullName, user: section.instructor.user
          } : null,
        });
      });
    };

    // Works for both Schedule.items and ScheduleGroup.entries
    processSection(item.sections?.lecture, 'lecture');
    processSection(item.sections?.tutorial, 'tutorial');
    processSection(item.sections?.lab, 'lab');
  }
  return events;
};

export async function fetchAndFormatSchedule(studentId) {
  const student = await Student.findById(studentId).lean();
  if (!student) throw httpError(404, 'Student not found.');

  const activeTermId = student.workflow?.term;
  if (!activeTermId) throw httpError(400, 'Student has no active term assigned.');

  let scheduleResponseData = { studentId, term: activeTermId };
  let listToMap = []; // Will hold either group.entries or schedule.items

  // --- BRANCHING LOGIC ---
  if (student.studentType === E.STUDENT_TYPES.NORMAL) {
    
    const currentAttempts = await CourseAttempt.find({
      student: studentId,
      term: activeTermId,
      result: E.ATTEMPT_RESULTS.IN_PROGRESS
    }).select('courseCode').lean();

    if (!currentAttempts || currentAttempts.length === 0) {
      throw httpError(404, 'No registered courses found for this term.');
    }

    const courseSignature = buildCourseSignature(currentAttempts.map(a => a.courseCode));

    const group = await ScheduleGroup.findOne({
      term: activeTermId,
      courseSignature: courseSignature,
      status: E.PUBLICATION_STATUS.PUBLISHED
    })
      .populate({ path: 'entries.course', select: 'code name creditHours' })
      .populate({ path: 'entries.offering', select: 'instructors' })
      .populate('entries.sections.lecture')
      .populate('entries.sections.tutorial')
      .populate('entries.sections.lab')
      .exec();

    if (!group) throw httpError(404, 'No published schedule group matches your registered courses exactly.');

    scheduleResponseData.state = group.status;
    scheduleResponseData.groupNumber = group.groupNumber;
    scheduleResponseData.groupId = group._id; // Saved for swapService to exclude it
    scheduleResponseData.courseSignature = courseSignature; // Saved for swapService
    listToMap = group.entries;

  } else {
    // ADVISING STUDENT
    const schedule = await Schedule.findOne({ student: studentId, kind: E.SCHEDULE_KINDS.ADVISING })
      .sort({ processedAt: -1, readyForReviewAt: -1 })
      .populate({ path: 'items.course', select: 'code name creditHours' })
      .populate({ path: 'items.offering', select: 'instructors' })
      .populate('items.sections.lecture')
      .populate('items.sections.tutorial')
      .populate('items.sections.lab')
      .exec();

    if (!schedule) throw httpError(404, 'No advising schedule found for this student.');

    scheduleResponseData.state = schedule.state;
    scheduleResponseData.courseSignature = schedule.courseSignature;
    listToMap = schedule.items;
  }

  scheduleResponseData.events = mapToGridEvents(listToMap);
  return scheduleResponseData;
}

export async function fetchScheduleVersions(studentId) {
  return Schedule.find({ student: studentId })
    .select('_id state kind createdAt updatedAt processedAt readyForReviewAt')
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();
}