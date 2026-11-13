// Mandatory-course removal requests: Req 64 (R65-R69 Coordinator handlers go here too).
import { createRemovalRequest } from '../services/mandatoryRemovalService.js';

// POST /api/mandatory-course-removal-requests
//   { studentId, courseId, reason, details, pairedCourseId? (restricted pair only), termId? }
export async function postRemovalRequest(req, res) {
  const request = await createRemovalRequest(req.user, req.body);
  res.status(201).json({
    message: `Removal of ${request.course.code} sent to the Coordinator for approval.`,
    request,
  });
}
