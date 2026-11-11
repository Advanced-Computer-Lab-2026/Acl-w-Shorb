// /api/graduation-plans — Reqs 103, 104, 105 (advisors).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createPlan, deletePlan, planningData, updatePlan,
} from '../controllers/graduationPlanController.js';

const router = Router();
router.use(requireAuth, requireRole(E.ROLES.ADVISOR));

router.get('/students/:studentId/planning', planningData);
router.post('/', createPlan);
router.put('/:id', updatePlan);
router.delete('/:id', deletePlan);

export default router;
