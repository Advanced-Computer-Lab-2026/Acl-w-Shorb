import Schedule from '../models/Schedule.js';
import mongoose from 'mongoose';
import { Student } from '../models/User.js'; // Adjust path
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import { getCurrentTerm } from './termService.js';
import { validateAdvisingSchedule } from './scheduleValidationService.js';

// One assigned section with its meetings, so a page can name the exact slot (Req 40).
const sectionView = (section) => (section ? {
  id: section._id, label: section.label, groupNumber: section.groupNumber, meetings: section.meetings,
} : null);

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

// The student's workflow term, or the current term for a student who has no schedule yet.
/** The term My Schedule shows: the student's workflow term, else the current term. Also used by calendar sync (R116). */
export async function activeTermFor(student) {
  return student.workflow?.term ?? (await getCurrentTerm())._id;
}

export async function fetchAndFormatSchedule(studentId, userRole, scheduleId) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (scheduleId != null && !mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');
  const student = await Student.findById(studentId).lean();
  if (!student) throw httpError(404, 'Student not found.');

  const activeTermId = await activeTermFor(student);
  
  const query = { 
    student: studentId, 
    term: activeTermId 
  };
  if (scheduleId) query._id = scheduleId;

  // if user is student, only fetch processed or ready for review schedules
  if (userRole && userRole == E.ROLES.STUDENT) {
    query.state = {
      $in: [
        E.SCHEDULE_STATES?.PROCESSED || 'processed',
        E.SCHEDULE_STATES?.READY_FOR_REVIEW || 'ready_for_review'
      ]
    };
  }

  const schedule = await Schedule.findOne(query)
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .populate({ path: 'items.course', select: 'code name creditHours contactHours prerequisites', populate: { path: 'prerequisites', select: 'code name' } })
    .populate({ path: 'items.offering', select: 'instructors status term' })
    .populate('items.sections.lecture')
    .populate('items.sections.tutorial')
    .populate('items.sections.lab')
    .populate('standardGroup', 'groupNumber label major semester status courseSignature')
    .exec();

  if (!schedule) throw httpError(404, 'No schedule found for this student in the active term.');

  const liveValidation = schedule.kind === E.SCHEDULE_KINDS.ADVISING
    && schedule.state === E.SCHEDULE_STATES.DRAFT
    && schedule.student && schedule.term
    ? await validateAdvisingSchedule(schedule)
    : schedule.validation;

  const scheduleResponseData = { 
    scheduleId: schedule._id,
    studentId, 
    term: activeTermId,
    kind: schedule.kind,
    state: schedule.state,
    revision: schedule.revision,
    credit: {
      standardAllowance: schedule.credit?.standardAllowance ?? null,
      approvedExtraHours: schedule.credit?.approvedExtraHours || 0,
      selectedHours: schedule.credit?.selectedHours || 0,
    },
    validation: liveValidation ? {
      checkedAt: liveValidation.checkedAt,
      isComplete: liveValidation.isComplete,
      issues: (liveValidation.issues || []).map((validationIssue) => ({
        code: validationIssue.code,
        blocking: validationIssue.blocking,
        message: validationIssue.message,
      })),
    } : null,
    readyForReviewAt: schedule.readyForReviewAt,
    processedAt: schedule.processedAt,
    events: mapToGridEvents(schedule.items),
    // Per-course items with their ids, used by the slot-change request form (Req 40).
    items: schedule.items.map((item) => ({
      id: item._id,
      courseCode: item.courseCode,
      courseName: item.course?.name,
      creditHours: item.creditHours,
      state: item.state,
      sections: {
        lecture: sectionView(item.sections?.lecture),
        tutorial: sectionView(item.sections?.tutorial),
        lab: sectionView(item.sections?.lab),
      },
    })),
  };

  // If it's a standard schedule, pass the group metadata back to the frontend
  if (schedule.kind === E.SCHEDULE_KINDS.STANDARD && schedule.standardGroup) {
    scheduleResponseData.groupNumber = schedule.standardGroup.groupNumber;
    scheduleResponseData.tutorialNumber = schedule.standardTutorial ?? null; // Req 30: same tutorial in every course
    scheduleResponseData.groupLabel = schedule.standardGroup.label;
    scheduleResponseData.groupMajor = schedule.standardGroup.major;
    scheduleResponseData.groupSemester = schedule.standardGroup.semester;
    scheduleResponseData.groupId = schedule.standardGroup._id;
    scheduleResponseData.groupStatus = schedule.standardGroup.status;
    scheduleResponseData.courseSignature = schedule.standardGroup.courseSignature;
  } else {
    scheduleResponseData.courseSignature = schedule.courseSignature;
  }

  return scheduleResponseData;
}

export async function fetchScheduleVersions(studentId, userRole) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  const student = await Student.findById(studentId).lean();
  if (!student) throw httpError(404, 'Student not found.');

  const activeTermId = await activeTermFor(student);

  const query = {
    student: studentId,
    term: activeTermId
  };

  // if user is student, only fetch processed or ready for review schedules
  if (userRole && userRole == E.ROLES.STUDENT) {
    query.state = {
      $in: [
        E.SCHEDULE_STATES?.PROCESSED || 'processed',
        E.SCHEDULE_STATES?.READY_FOR_REVIEW || 'ready_for_review'
      ]
    };
  }
  
  return Schedule.find(query)
    .select('_id state kind createdAt updatedAt processedAt readyForReviewAt')
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();
}

export async function fetchStudentCourseSchedule(studentId, courseId) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (!mongoose.isValidObjectId(courseId)) throw httpError(400, 'Invalid course ID.');

  const student = await Student.findById(studentId).lean();
  if (!student) throw httpError(404, 'Student not found.');

  const activeTermId = await activeTermFor(student);

  // FIX: Removed .lean() and used .exec() to preserve Mongoose virtuals (startTime / endTime)
  const schedule = await Schedule.findOne({ 
    student: studentId, 
    term: activeTermId,
    state: {
      $in: [
        E.SCHEDULE_STATES?.PROCESSED || 'processed',
        E.SCHEDULE_STATES?.READY_FOR_REVIEW || 'ready_for_review'
      ]
    }
  })
    .populate({ path: 'items.course', select: 'code name creditHours' })
    .populate('items.sections.lecture')
    .populate('items.sections.tutorial')
    .populate('items.sections.lab')
    .populate('items.sections.lecture.instructor', 'fullName user')
    .populate('items.sections.tutorial.instructor', 'fullName user')
    .populate('items.sections.lab.instructor', 'fullName user')
    .exec(); // <-- Changed from .lean()

  if (!schedule) throw httpError(404, 'No active schedule found for this student.');

  // Find the specific course in the student's schedule
  const courseItem = schedule.items.find(
    item => item.course && item.course._id.toString() === courseId.toString()
  );

  if (!courseItem) throw httpError(404, 'Course not found in your assigned schedule.');

  // Helper to format a section for the frontend
  const formatSection = (section, type) => {
    if (!section || !section.meetings || section.meetings.length === 0) return null;
    
    return {
      id: section._id,
      type: type,
      groupLabel: section.label || `Group ${section.groupNumber}`,
      instructor: section.instructor ? section.instructor.fullName : 'TBA',
      meetings: section.meetings.map(m => ({
        day: m.day,
        startTime: m.startTime, // These will now properly resolve!
        endTime: m.endTime,
        room: m.room
      }))
    };
  };

  return {
    courseId: courseItem.course._id,
    courseCode: courseItem.course.code,
    courseName: courseItem.course.name,
    creditHours: courseItem.course.creditHours,
    sections: {
      lecture: formatSection(courseItem.sections?.lecture, 'Lecture'),
      tutorial: formatSection(courseItem.sections?.tutorial, 'Tutorial'),
      lab: formatSection(courseItem.sections?.lab, 'Lab')
    }
  };
}
