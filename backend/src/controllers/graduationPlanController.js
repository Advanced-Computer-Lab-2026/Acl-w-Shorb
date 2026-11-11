// Req 103 — advisors create graduation plans for advising students.
import { createGraduationPlan, getPlanningData } from '../services/graduationPlanService.js';

// GET /api/graduation-plans/students/:studentId/planning — remaining courses, next terms and their limits.
export async function planningData(req, res) {
  res.json(await getPlanningData(req.user, req.params.studentId));
}

// POST /api/graduation-plans — creates a draft plan; 400 with `details` listing every problem.
export async function createPlan(req, res) {
  res.status(201).json(await createGraduationPlan(req.user, req.body));
}
