import ScheduleGroup from '../models/ScheduleGroup.js';
import * as scheduleService from './scheduleService.js';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';

export async function getSwapScheduleData(studentId) {
  
  // 1. Fetch the student's current schedule using the shared Schedule Service!
  let currentScheduleData;
  try {
    currentScheduleData = await scheduleService.fetchAndFormatSchedule(studentId);
  } catch (error) {
    // Re-throw with a swap-specific context if needed, or just let the httpError bubble up
    throw error; 
  }

  if (!currentScheduleData.groupId) {
    throw httpError(403, 'Whole-schedule swaps are only available for students assigned to a standard study group.');
  }

  if (!currentScheduleData.courseSignature) {
    throw httpError(400, 'You do not have a valid course signature to swap with.');
  }

  // 2. Query eligible swap groups with the EXACT course signature
  const query = {
    term: currentScheduleData.term,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    courseSignature: currentScheduleData.courseSignature,
    _id: { $ne: currentScheduleData.groupId } // Exclude current group
  };

  const eligibleGroups = await ScheduleGroup.find(query)
    .populate({ path: 'entries.course', select: 'code name' })
    .populate('entries.sections.lecture')
    .populate('entries.sections.tutorial')
    .populate('entries.sections.lab')
    .sort({ groupNumber: 1 });

  // 3. Return pre-formatted data for the React ScheduleGrid
  return {
    currentScheduleEvents: currentScheduleData.events,
    destinations: eligibleGroups.map(group => ({
      _id: group._id,
      groupNumber: group.groupNumber,
      label: group.label,
      // Re-use the mapper from the schedule service!
      events: scheduleService.mapToGridEvents(group.entries) 
    }))
  };
}