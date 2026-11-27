// Mandatory-course removal requests: Req 64 (Advisor) and Req 65-69 (Coordinator).
import {
  createRemovalRequest, decideRemovalRequest, getRemovalRequest, listRemovalRequests, removalAdvisorOptions, removalCourseOptions,
} from '../services/mandatoryRemovalService.js';

// POST /api/mandatory-course-removal-requests
//   { studentId, courseId, reason, details, pairedCourseId? (restricted pair only), termId? }
export async function postRemovalRequest(req, res) {
  const request = await createRemovalRequest(req.user, req.body);
  res.status(201).json({
    message: `Removal of ${request.course.code} sent to the Coordinator for approval.`,
    request,
  });
}

// GET /api/mandatory-course-removal-requests?search=&advisor=&status=&from=&to=&termId=&page=&pageSize=
export async function getRemovalRequests(req, res) {
  res.json(await listRemovalRequests(req.query));
}

// GET /api/mandatory-course-removal-requests/advisor-options
export async function getRemovalAdvisorOptions(req, res) {
  res.json({ advisors: await removalAdvisorOptions() });
}

// GET /api/mandatory-course-removal-requests/course-options
export async function getRemovalCourseOptions(req, res) {
  res.json({ courses: await removalCourseOptions() });
}

// GET /api/mandatory-course-removal-requests/:id
export async function getRemovalRequestDetails(req, res) {
  res.json({ request: await getRemovalRequest(req.params.id) });
}

// PATCH /api/mandatory-course-removal-requests/:id/decision  { decision: 'approved' | 'rejected', note }
export async function patchRemovalDecision(req, res) {
  const result = await decideRemovalRequest(req.user, req.params.id, req.body);
  const { request } = result;
  const approved = request.status === 'approved';
  const removedFrom = result.scheduleChanges.length;
  let message = approved
    ? `Approved: ${request.course.code} is no longer mandatory for ${request.student.fullName}${request.termName ? ` in ${request.termName}` : ''}.`
    : `Rejected: ${request.course.code} stays mandatory for ${request.student.fullName}.`;
  if (approved && removedFrom) {
    message += ` It was removed from ${removedFrom === 1 ? 'the draft schedule' : `${removedFrom} unprocessed schedules`}.`;
  }
  const closed = result.closedSlotChangeRequests;
  if (approved && closed) {
    message += ` ${closed === 1 ? 'A pending slot-change request' : `${closed} pending slot-change requests`} on it ${closed === 1 ? 'was' : 'were'} closed as rejected and the student was notified.`;
  }
  res.json({ message, ...result });
}
