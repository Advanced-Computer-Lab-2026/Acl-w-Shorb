import ScheduleGroup from '../models/ScheduleGroup.js';
import AcademicTerm from '../models/AcademicTerm.js';
import * as scheduleService from './scheduleService.js';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';
import { findOpenRequestsForTerm, swapBlockedReason, wantsPlace } from './swapRequestService.js';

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

  // 2. Eligible destinations (Req 34): every other TUTORIAL of a published template of the same term,
  // major and semester (a CS student never swaps with a DMET student) whose course set is EXACTLY the
  // student's. A tutorial is a complete weekly schedule: its group's lectures + that tutorial number.
  const query = {
    term: currentScheduleData.term,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    courseSignature: currentScheduleData.courseSignature,
    major: currentScheduleData.groupMajor,
    semester: currentScheduleData.groupSemester,
  };

  // A student who already passed one of the group's courses has fewer courses than every destination.
  const blockedReason = await swapBlockedReason(studentId, currentScheduleData.term);
  const eligibleGroups = blockedReason ? [] : await ScheduleGroup.find(query)
    .populate({ path: 'entries.course', select: 'code name creditHours' })
    .populate('entries.sections.lecture')
    .populate('entries.sections.tutorial')
    .populate('entries.sections.lab')
    .sort({ groupNumber: 1 });

  const myGroup = String(currentScheduleData.groupId);
  const myTutorial = currentScheduleData.tutorialNumber ?? null;
  const openRequests = await findOpenRequestsForTerm(studentId, currentScheduleData.term);
  const destinations = eligibleGroups.flatMap((group) => {
    // Templates made before tutorials existed have one timetable (tutorial null).
    const tutorials = group.tutorialNumbers?.length ? group.tutorialNumbers : [null];
    return tutorials
      .filter((n) => !(String(group._id) === myGroup && (myTutorial === null || n === myTutorial)))
      .map((n) => ({
        _id: group._id,
        groupNumber: group.groupNumber,
        tutorialNumber: n,
        openRequestIds: openRequests.filter((request) => wantsPlace(request, group._id, n)).map((request) => request._id),
        label: n ? `Group ${group.groupNumber} · Tutorial ${n}` : group.label,
        // Re-use the mapper from the schedule service!
        events: scheduleService.mapToGridEvents(group.entries.filter((e) => (e.tutorialNumber ?? null) === n)),
      }));
  });

  const term = await AcademicTerm.findById(currentScheduleData.term).select('swapDeadline termEnd').lean();

  // 3. Return pre-formatted data for the React ScheduleGrid
  return {
    currentGroupNumber: currentScheduleData.groupNumber,
    currentTutorialNumber: myTutorial,
    swapDeadline: term?.swapDeadline ?? null, // Req 35: submitting is blocked after it
    // When submitting really closes: swapDeadline, unless DEV_DEADLINES_OPEN keeps swaps open.
    swapClosesAt: term ? effectiveDeadline(term, E.TERM_DEADLINES.SWAP) : null,
    currentScheduleEvents: currentScheduleData.events,
    blockedReason,
    destinations,
  };
}
