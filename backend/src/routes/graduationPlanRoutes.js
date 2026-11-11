// /api/graduation-plans — Reqs 103–106 (advisors).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createPlan, deletePlan, getPlan, listPlans, planningData, updatePlan,
} from '../controllers/graduationPlanController.js';

const router = Router();
router.use(requireAuth, requireRole(E.ROLES.ADVISOR));

router.get('/students/:studentId/planning', planningData);
router.get('/', listPlans);
router.get('/:id', getPlan);
router.post('/', createPlan);
router.put('/:id', updatePlan);
router.delete('/:id', deletePlan);

export default router;
