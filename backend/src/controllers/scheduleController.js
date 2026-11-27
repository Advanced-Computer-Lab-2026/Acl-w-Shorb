import * as scheduleService from '../services/scheduleService.js';
import { createOrResumeAdvisingDraft } from '../services/advisingScheduleDraftService.js';
import { getEligibleAdvisingCourses } from '../services/advisingCourseEligibilityService.js';
import { assertCanBuildDrafts } from '../services/advisingDraftService.js';
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import { markReadyForStudentReview, returnScheduleToDraft } from '../services/scheduleReadinessService.js';
import { processAdvisingSchedule } from '../services/scheduleProcessingService.js';

export async function getUpcomingSlots(req, res, next) {
  try {
    res.status(200).json(await scheduleService.fetchUpcomingSlots(req.user));
  } catch (error) {
    if (error.expose) return next(error);
    next(httpError(500, 'Failed to fetch the upcoming slot.'));
  }
}

export async function createAdvisingDraft(req, res) {
  const result = await createOrResumeAdvisingDraft(req.params.studentId, req.user);
  res.status(result.created ? 201 : 200).json(result);
}

export async function getEligibleCoursesForAdvisingDraft(req, res) {
  // Req 70: same access as building the draft, so an Advisor removed from the advising system gets 403.
  assertCanBuildDrafts(req.user);
  res.json(await getEligibleAdvisingCourses(req.params.studentId, req.params.scheduleId));
}


export async function getStudentSchedule(req, res, next) {
  try {
    const { studentId } = req.params;
    const user = req.user;

    if (studentId && studentId !== user._id.toString()) {
      const allowedRoles = [E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR];
      if (!allowedRoles.includes(user.role)) {
        throw httpError(403, 'You do not have permission to view this student\'s schedule.');
      }
    }

    const targetStudentId = studentId || user._id;
    const scheduleData = await scheduleService.fetchAndFormatSchedule(targetStudentId, user.role, req.query.scheduleId);

    res.status(200).json(scheduleData);
  } catch (error) {
    if (error.expose) return next(error);
    console.error(`[getStudentSchedule] Error: ${error.message}`);
    next(httpError(500, 'An unexpected error occurred while retrieving the student schedule.'));
  }
}

export async function getStudentScheduleVersions(req, res, next) {
  try {
    const { studentId } = req.params;
    const user = req.user;

    if (studentId !== user._id.toString()) {
      const allowedRoles = [E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR];
      if (!allowedRoles.includes(user.role)) {
        throw httpError(403, 'You do not have permission to view schedule versions for this student.');
      }
    }

    const schedules = await scheduleService.fetchScheduleVersions(studentId, user.role);
    res.status(200).json({ schedules });
  } catch (error) {
    if (error.expose) return next(error); // errors made with httpError() keep their status and message
    console.error(`[getStudentScheduleVersions] Error: ${error.message}`);
    next(httpError(500, 'Failed to fetch student schedule versions.'));
  }
}

export async function markScheduleReadyForReview(req, res) {
  const schedule = await markReadyForStudentReview(req.params.scheduleId, req.user);
  res.status(200).json({
    message: 'Schedule marked Ready for Student Review.',
    schedule,
  });
}

export async function processSchedule(req, res) {
  const schedule = await processAdvisingSchedule(req.params.scheduleId, req.user);
  res.status(200).json({ message: 'Schedule processed successfully.', schedule });
}

export async function returnAdvisingScheduleToDraft(req, res) {
  const schedule = await returnScheduleToDraft(req.params.scheduleId, req.user);
  res.json({ message: 'Schedule returned to draft and hidden from the student.', schedule });
}

export async function reopenAdvisingSchedule(req, res, next) {
  try {
    const schedule = await scheduleService.reopenSchedule(req.params.scheduleId, req.body?.reason, req.user);
    res.status(200).json({
      message: 'Schedule reopened as a draft. It is now hidden from the student.',
      schedule,
    });
  } catch (error) {
    if (error.expose) return next(error);
    console.error(`[reopenAdvisingSchedule] Error: ${error.message}`);
    next(httpError(500, 'The schedule could not be reopened.'));
  }
}

// Renamed to getCourseScheduleForStudent
export async function getCourseScheduleForStudent(req, res, next) {
  try {
    const { studentId, courseId } = req.params;
    const user = req.user;

    // Optional but recommended: check permissions like you did in other routes
    if (studentId !== user._id.toString()) {
      const allowedRoles = [E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR];
      if (!allowedRoles.includes(user.role)) {
        throw httpError(403, 'You do not have permission to view this schedule.');
      }
    }

    const scheduleData = await scheduleService.fetchStudentCourseSchedule(studentId, courseId);
    res.status(200).json(scheduleData);
  } catch (error) {
    if (error.expose) return next(error);
    next(httpError(500, 'Failed to fetch course schedule.'));
  }  
}
