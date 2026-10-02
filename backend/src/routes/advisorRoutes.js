import { Router } from 'express';
import * as E from '../constants/index.js';
import { lookupAdvisor, addAdvisor } from '../controllers/advisorController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/lookup', requireAuth, requireRole(E.ROLES.COORDINATOR), lookupAdvisor);
router.post('/', requireAuth, requireRole(E.ROLES.COORDINATOR), addAdvisor);

export default router;
