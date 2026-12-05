import { applyAutoSchedule, previewAutoSchedule } from '../services/advisingAutoScheduleService.js';

// POST /api/schedule/:studentId/auto-schedule/preview
export async function postAutoSchedulePreview(req, res) {
  res.json(await previewAutoSchedule(req.params.studentId, req.body, req.user));
}

// POST /api/schedule/:studentId/auto-schedule/apply
export async function postAutoScheduleApply(req, res) {
  const result = await applyAutoSchedule(req.params.studentId, req.body, req.user);
  res.status(result.created ? 201 : 200).json(result);
}
