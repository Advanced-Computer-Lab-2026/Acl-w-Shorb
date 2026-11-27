// Advising profile and draft building: Reqs 59, 60, 63. Rules live in services/advising*.js.
import { getAdvisingProfile } from '../services/advisingProfileService.js';
import {
  addBachelorProject, addEligibleCourse, cancelBachelorRegistration, addMandatoryCourses, listMandatoryCourses, removeEligibleCourse,
} from '../services/advisingDraftService.js';

// GET /api/students/:id/advising-profile?termId=  (Req 59)
export async function getStudentAdvisingProfile(req, res) {
  res.json(await getAdvisingProfile(req.user, req.params.id, req.query.termId));
}

// GET /api/students/:id/advising-schedule/mandatory-courses?termId=  (Req 61, 63)
export async function getMandatoryCourses(req, res) {
  res.json(await listMandatoryCourses(req.user, req.params.id, req.query.termId));
}

// POST /api/students/:id/advising-schedule/mandatory-courses  { courseIds: [], termId? }  (Req 63)
export async function postMandatoryCourses(req, res) {
  const result = await addMandatoryCourses(req.user, req.params.id, {
    termId: req.body?.termId, courseIds: req.body?.courseIds,
  });
  res.status(result.created ? 201 : 200).json({
    message: `Added ${result.added.join(', ')} as mandatory course${result.added.length === 1 ? '' : 's'}.`,
    ...result,
  });
}

// POST /api/students/:id/advising-schedule/courses { scheduleId, courseId } (Req 71)
export async function postEligibleCourse(req, res) {
  const result = await addEligibleCourse(req.user, req.params.id, {
    scheduleId: req.body?.scheduleId,
    courseId: req.body?.courseId,
  });
  res.status(result.created ? 201 : 200).json({
    message: `Added ${result.added[0]} to the draft schedule.`,
    ...result,
  });
}

// DELETE /api/students/:id/advising-schedule/:scheduleId/courses/:itemId (Req 72)
export async function deleteEligibleCourse(req, res) {
  const result = await removeEligibleCourse(
    req.user, req.params.id, req.params.scheduleId, req.params.itemId,
  );
  res.json({
    message: `Removed ${result.removed} from the draft schedule.`,
    ...result,
  });
}

// POST /api/students/:id/advising-schedule/bachelor-project  { season: 'winter' | 'spring', termId? }  (Req 60)
export async function postBachelorProject(req, res) {
  const result = await addBachelorProject(req.user, req.params.id, {
    termId: req.body?.termId, season: req.body?.season,
  });
  // Req 60: the other season registers the project for that term; it is added when that term's draft opens.
  if (result.registered) {
    res.status(201).json({
      message: `Registered the bachelor project for ${result.registered.termName}. It will be added when that term's draft is created.`,
      ...result,
    });
    return;
  }
  const { extraHoursNeeded, uncoveredHours } = result.schedule.credit;
  // Req 60: the project takes every normal hour, so the other courses must come from approved extra hours.
  const extraNote = uncoveredHours > 0
    ? ` The other courses (${extraHoursNeeded} hours) are now extra hours: request them before the schedule can be processed.`
    : '';
  res.status(result.created ? 201 : 200).json({
    message: `Added ${result.added[0]} for ${result.season[0].toUpperCase()}${result.season.slice(1)}.${extraNote}`,
    ...result,
  });
}

// DELETE /api/students/:id/advising-schedule/bachelor-project/registration  (Req 60)
export async function deleteBachelorRegistration(req, res) {
  const result = await cancelBachelorRegistration(req.user, req.params.id);
  res.json({ message: `Cancelled the bachelor project registration for ${result.cancelled.termName}.`, ...result });
}
