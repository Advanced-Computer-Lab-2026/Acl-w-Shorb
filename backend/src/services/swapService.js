import Schedule from '../models/Schedule.js';
import ScheduleGroup from '../models/ScheduleGroup.js';
import { Student } from '../models/User.js'; // Adjust path to where Student is exported
import * as E from '../constants/index.js';

// Helper to map DB schedule items / group entries to the flat 'events' array for the UI grid
const mapToGridEvents = (list = []) => {
  const events = [];
  list.forEach(item => {
    ['lecture', 'tutorial', 'lab'].forEach(type => {
      const section = item.sections?.[type];
      if (section && section.day) {
        events.push({
          courseCode: item.courseCode,
          courseName: item.course?.name || '', // Works if course is populated
          type: type,
          day: section.day,
          startTime: section.startTime,
          endTime: section.endTime,
          room: section.room || '',
        });
      }
    });
  });
  return events;
};

export async function getScheduleData(studentId) {
  // 1. Get the student's active term from their workflow state
  const student = await Student.findById(studentId).select('workflow').lean();
  const activeTermId = student?.workflow?.term;

  if (!activeTermId) {
    throw new Error('No active term found for this student.');
  }

  // 2. Fetch the student's active schedule for this term and populate sections
  const currentSchedule = await Schedule.findOne({
    student: studentId,
    term: activeTermId,
    kind: E.SCHEDULE_KINDS.STANDARD
  })
    .populate([
      { path: 'items.course', select: 'name code' },
      { path: 'items.sections.lecture' },
      { path: 'items.sections.tutorial' },
      { path: 'items.sections.lab' }
    ])
    .lean();

  if (!currentSchedule || !currentSchedule.courseSignature) {
    throw new Error('You do not have a registered schedule available to swap.');
  }

  // 3. Query eligible swap groups with the EXACT course signature
  const eligibleGroups = await ScheduleGroup.find({
    term: activeTermId,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    courseSignature: currentSchedule.courseSignature,
    _id: { $ne: currentSchedule.standardGroup } // Exclude their current group
  })
    .populate([
      { path: 'entries.course', select: 'name code' },
      { path: 'entries.sections.lecture' },
      { path: 'entries.sections.tutorial' },
      { path: 'entries.sections.lab' }
    ])
    .sort({ groupNumber: 1 })
    .lean();

  // 4. Return everything pre-formatted for the React ScheduleGrid
  return {
    currentScheduleEvents: mapToGridEvents(currentSchedule.items),
    destinations: eligibleGroups.map(group => ({
      _id: group._id,
      groupNumber: group.groupNumber,
      label: group.label,
      events: mapToGridEvents(group.entries) // Pre-mapped!
    }))
  };
}