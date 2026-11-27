import Schedule from '../models/Schedule.js';
import { notify } from './notificationService.js';
import Section from '../models/Section.js';
import mongoose from 'mongoose';
import { Student } from '../models/User.js'; // Adjust path
import ScheduleActivity from '../models/ScheduleActivity.js';
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import { getCurrentTerm } from './termService.js';
import { populateForValidation, validateAdvisingSchedule } from './scheduleValidationService.js';
import { assertCanBuildDrafts } from './advisingDraftService.js';
import { WorkflowService } from './workflowService.js';
import { revokeReversedExtraHoursOnReopen } from './extraHoursRevocationService.js';
import personSnapshot from '../utils/personSnapshot.js';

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

const WEEKDAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export async function fetchUpcomingSlots(user) {
  const term = await getCurrentTerm();
  if (!term) return { slot: null };

  const sections = await Section.find({
    term: term._id,
    $or: [
      { 'instructor.email': String(user.email).toLowerCase() },
      { 'instructor.user': user._id },
    ],
  })
    .populate('course', 'code name')
    .populate('offering', 'courseCode instructors')
    .lean();

  const now = new Date();
  const nowMinutes = (now.getHours() * 60) + now.getMinutes();
  const candidates = [];

  for (const section of sections) {
    for (const meeting of section.meetings || []) {
      const meetingDayIndex = WEEKDAY_CODES.indexOf(meeting.day);
      if (meetingDayIndex < 0) continue;
      const startMinutes = meeting.startMinute
        ?? (meeting.startTime ? Number(meeting.startTime.split(':')[0]) * 60 + Number(meeting.startTime.split(':')[1]) : null);
      if (startMinutes == null) continue;

      const occurrence = new Date(now);
      occurrence.setSeconds(0, 0);
      occurrence.setDate(now.getDate() + ((meetingDayIndex - now.getDay() + 7) % 7));
      occurrence.setHours(Math.floor(startMinutes / 60), startMinutes % 60, 0, 0);
      if (occurrence.getTime() <= now.getTime()) {
        const jsTodayIndex = now.getDay();
        if (meetingDayIndex === jsTodayIndex && startMinutes > nowMinutes) {
          // Already handled below; occurrence remains in the past only for elapsed time.
        } else {
          occurrence.setDate(occurrence.getDate() + 7);
        }
      }

      candidates.push({
        courseCode: section.course?.code || section.offering?.courseCode || '',
        courseName: section.course?.name || '',
        type: section.type,
        label: section.label || `${section.type} ${section.groupNumber}`,
        day: meeting.day,
        startTime: meeting.startTime || `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`,
        endTime: meeting.endTime || (meeting.endMinute != null
          ? `${String(Math.floor(meeting.endMinute / 60)).padStart(2, '0')}:${String(meeting.endMinute % 60).padStart(2, '0')}`
          : ''),
        room: meeting.room || '',
        occurrence: occurrence.toISOString(),
      });
    }
  }

  candidates.sort((a, b) => new Date(a.occurrence) - new Date(b.occurrence));
  return { slot: candidates[0] || null };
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

  const schedule = await populateForValidation(Schedule.findOne(query)
    .sort({ processedAt: -1, readyForReviewAt: -1 }))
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
      source: item.source,
      isMandatory: item.isMandatory,
      state: item.state,
      // Req 75-79: which slots the course needs (from its contact hours), e.g. ['lecture', 'tutorial'].
      requiredComponents: item.course?.requiredComponents ?? [],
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
    .select('_id state kind revision createdAt updatedAt processedAt readyForReviewAt lastReopenedAt')
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();
}

/**
 * Req 82: return a processed advising schedule to a hidden, unvalidated draft.
 * The schedule, append-only activity entry and derived student workflow move together.
 */
export async function reopenSchedule(scheduleId, rawReason, actor) {
  // Advisors must still be in the advising system (Req 11, 12); Coordinators always may.
  assertCanBuildDrafts(actor);
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (!reason) throw httpError(400, 'A reason is required to reopen the schedule.');
  if (reason.length > 1000) throw httpError(400, 'The reopening reason must be 1,000 characters or fewer.');

  return mongoose.connection.transaction(async (session) => {
    const schedule = await Schedule.findById(scheduleId).session(session);
    if (!schedule) throw httpError(404, 'Schedule not found.');
    if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING) {
      throw httpError(409, 'Only advising schedules can be reopened.');
    }
    if (schedule.state !== E.SCHEDULE_STATES.PROCESSED) {
      throw httpError(409, 'Only a processed advising schedule can be reopened.');
    }

    const student = await Student.findById(schedule.student).select('fullName studentType').session(session);
    if (!student) throw httpError(404, 'Student not found.');
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
      throw httpError(409, 'Only an advising student schedule can be reopened.');
    }

    const at = new Date();
    schedule.state = E.SCHEDULE_STATES.DRAFT;
    schedule.revision += 1;
    schedule.validation = { isComplete: false, issues: [] };
    schedule.lastReopenedAt = at;
    schedule.lastReopenedBy = personSnapshot(actor);
    schedule.lastReopenReason = reason;
    // The draft is no longer ready or processed; the history stays in ScheduleActivity. Clearing these
    // also stops the reopened draft sorting as the latest processed version.
    schedule.readyForReviewAt = undefined;
    schedule.readyForReviewBy = undefined;
    schedule.processedAt = undefined;
    schedule.processedBy = undefined;
    await schedule.save({ session });
    await notify(E.NOTIFICATION_TYPES.SCHEDULE_REOPENED, {
      studentId: schedule.student, entity: { kind: 'Schedule', id: schedule._id }, occurrence: schedule.revision,
      // The reason is the staff member's own text: add a full stop only when it does not end with one already.
      message: `Your advising schedule was reopened for changes. Reason: ${reason.trim().replace(/[.!?]$/, '')}. You will be notified when it is ready for review again.`,
    }, { session });
    await revokeReversedExtraHoursOnReopen(schedule, personSnapshot(actor), at, session);

    await ScheduleActivity.create([{
      student: schedule.student,
      studentId: schedule.studentId,
      studentName: student.fullName,
      schedule: schedule._id,
      term: schedule.term,
      scheduleRevision: schedule.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED,
      actor: personSnapshot(actor),
      reason,
      at,
    }], { session });

    await WorkflowService.recomputeForTerm([schedule.student], schedule.term, session);

    return {
      scheduleId: schedule._id,
      state: schedule.state,
      revision: schedule.revision,
      lastReopenedAt: schedule.lastReopenedAt,
      lastReopenReason: schedule.lastReopenReason,
    };
  });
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
