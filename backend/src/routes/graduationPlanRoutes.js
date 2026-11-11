// /api/graduation-plans — Req 103 (advisors).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createPlan, planningData } from '../controllers/graduationPlanController.js';

const router = Router();
router.use(requireAuth, requireRole(E.ROLES.ADVISOR));

router.get('/students/:studentId/planning', planningData);
router.post('/', createPlan);

export default router;
