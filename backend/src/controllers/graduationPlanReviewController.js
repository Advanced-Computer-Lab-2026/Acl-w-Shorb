// Req 110-114: Coordinator review of graduation plans, and the student's accepted plan.
import {
  decidePlan, getMyAcceptedPlan, getPlanForReview, listPlansForReview, planAdvisorOptions,
} from '../services/graduationPlanReviewService.js';

// GET /api/graduation-plans (Coordinator) ?status&advisor&from&to&search&page&pageSize   (Req 110, 111, 112)
export async function listPlansForCoordinator(req, res) {
  res.json(await listPlansForReview(req.query));
}

// GET /api/graduation-plans/advisor-options (Coordinator)                                  (Req 111)
export async function getPlanAdvisorOptions(req, res) {
  res.json({ advisors: await planAdvisorOptions() });
}

// GET /api/graduation-plans/:id (Coordinator): a submitted or accepted plan with its history (Req 110)
export async function getPlanForCoordinator(req, res) {
  res.json({ plan: await getPlanForReview(req.params.id) });
}

// PATCH /api/graduation-plans/:id/decision (Coordinator) { decision: 'approved' | 'rejected', note }  (Req 113)
export async function patchPlanDecision(req, res) {
  res.json(await decidePlan(req.user, req.params.id, req.body));
}

// GET /api/graduation-plans/accepted (Advising student)                                    (Req 114)
export async function getAcceptedPlan(req, res) {
  res.json(await getMyAcceptedPlan(req.user));
}
