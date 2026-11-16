// /api/graduation-plans — Reqs 103–107 (Advisors), 110–113 (Coordinator review), 114 (advising student).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createPlan, deletePlan, getPlan, listPlans, planningData, submitPlan, updatePlan,
} from '../controllers/graduationPlanController.js';
import {
  getAcceptedPlan, getPlanAdvisorOptions, getPlanForCoordinator, listPlansForCoordinator, patchPlanDecision,
} from '../controllers/graduationPlanReviewController.js';

const router = Router();
router.use(requireAuth);

const advisor = requireRole(E.ROLES.ADVISOR);
const coordinator = requireRole(E.ROLES.COORDINATOR);
// Same URL, different view: an Advisor gets the plans they created (Req 106, 110), a Coordinator every
// submitted or accepted plan (Req 110). Drafts stay private to their Advisor either way.
const byRole = (forAdvisor, forCoordinator) => [
  requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR),
  (req, res) => (req.user.role === E.ROLES.COORDINATOR ? forCoordinator(req, res) : forAdvisor(req, res)),
];

// Fixed paths first, so they are not read as a plan id.
router.get('/accepted', requireRole(E.ROLES.STUDENT), getAcceptedPlan);           // Req 114
router.get('/advisor-options', coordinator, getPlanAdvisorOptions);                // Req 111
router.get('/students/:studentId/planning', advisor, planningData);

router.get('/', ...byRole(listPlans, listPlansForCoordinator));                   // Req 106 / 110-112
router.get('/:id', ...byRole(getPlan, getPlanForCoordinator));                    // Req 106 / 110
router.post('/', advisor, createPlan);
router.put('/:id', advisor, updatePlan);
router.delete('/:id', advisor, deletePlan);
router.post('/:id/submit', advisor, submitPlan);
router.patch('/:id/decision', coordinator, patchPlanDecision);                     // Req 113

export default router;
