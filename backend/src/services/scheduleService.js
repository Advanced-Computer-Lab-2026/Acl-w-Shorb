import Schedule from '../models/Schedule.js';
import mongoose from 'mongoose';
import { Student } from '../models/User.js'; // Adjust path
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import { getCurrentTerm } from './termService.js';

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
async function activeTermFor(student) {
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
    .populate({ path: 'items.course', select: 'code name creditHours' })
    .populate({ path: 'items.offering', select: 'instructors' })
    .populate('items.sections.lecture')
    .populate('items.sections.tutorial')
    .populate('items.sections.lab')
    .populate('standardGroup', 'groupNumber status courseSignature')
    .exec();

  if (!schedule) throw httpError(404, 'No schedule found for this student in the active term.');

  const scheduleResponseData = { 
    scheduleId: schedule._id,
    studentId, 
    term: activeTermId,
    state: schedule.state,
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
