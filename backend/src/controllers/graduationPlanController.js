// Reqs 103–107 — advisors create, update, delete, view and submit their graduation plans for advising students.
import {
  createGraduationPlan, deleteGraduationPlan, getMyGraduationPlan, getPlanningData, listMyGraduationPlans,
  submitGraduationPlan, updateGraduationPlan,
} from '../services/graduationPlanService.js';

// GET /api/graduation-plans/students/:studentId/planning — remaining courses, next terms and their limits.
export async function planningData(req, res) {
  res.json(await getPlanningData(req.user, req.params.studentId));
}

// GET /api/graduation-plans — Req 106: my plans (drafts are visible to me only).
export async function listPlans(req, res) {
  res.json(await listMyGraduationPlans(req.user, req.query));
}

// GET /api/graduation-plans/:id — Req 106: one of my plans; 404 for anyone else's.
export async function getPlan(req, res) {
  res.json(await getMyGraduationPlan(req.user, req.params.id));
}

// POST /api/graduation-plans — Req 103: creates a draft plan; 400 with `details` listing every problem.
// Req 106: { unfinished: true } saves a draft with courses still unassigned.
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

// POST /api/graduation-plans/:id/submit — Req 107: submit my finalized draft; it becomes read-only.
export async function submitPlan(req, res) {
  res.json(await submitGraduationPlan(req.user, req.params.id));
}
