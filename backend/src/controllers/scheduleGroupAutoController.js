// Coordinator endpoints for auto-creating standard schedule templates (normal students).
import { createAutoTemplates, previewAutoTemplates } from '../services/scheduleGroupAutoService.js';

// POST /api/schedule-groups/auto-create/preview
export async function postAutoCreatePreview(req, res) {
  res.json(await previewAutoTemplates(req.body));
}

// POST /api/schedule-groups/auto-create/apply
export async function postAutoCreateApply(req, res) {
  const result = await createAutoTemplates(req.body, req.user);
  res.status(result.created.length ? 201 : 200).json(result);
}
