import { Router } from 'express';
import * as E from '../constants/index.js';
import { assignAdvisor } from '../controllers/studentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.put('/:id/advisor', requireAuth, requireRole(E.ROLES.COORDINATOR), assignAdvisor);

export default router;
