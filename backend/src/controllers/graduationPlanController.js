// Reqs 103, 104, 105 — advisors create, update and delete graduation plans for advising students.
import {
  createGraduationPlan, deleteGraduationPlan, getPlanningData, updateGraduationPlan,
} from '../services/graduationPlanService.js';

// GET /api/graduation-plans/students/:studentId/planning — remaining courses, next terms and their limits.
export async function planningData(req, res) {
  res.json(await getPlanningData(req.user, req.params.studentId));
}

// POST /api/graduation-plans — Req 103: creates a draft plan; 400 with `details` listing every problem.
export async function createPlan(req, res) {
  res.status(201).json(await createGraduationPlan(req.user, req.body));
}

// PUT /api/graduation-plans/:id — Req 104: update my own draft; submitted plans return 409.
export async function updatePlan(req, res) {
  res.json(await updateGraduationPlan(req.user, req.params.id, req.body));
}

// DELETE /api/graduation-plans/:id — Req 105: delete my own draft; submitted plans return 409.
export async function deletePlan(req, res) {
  await deleteGraduationPlan(req.user, req.params.id);
  res.status(204).end();
}
