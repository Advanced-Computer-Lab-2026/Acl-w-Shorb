import { Router } from 'express';
import * as E from '../constants/index.js';
import { listAdvisors, lookupAdvisor, addAdvisor, removeAdvisor } from '../controllers/advisorController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR), listAdvisors);
router.get('/lookup', requireAuth, requireRole(E.ROLES.COORDINATOR), lookupAdvisor);
router.post('/', requireAuth, requireRole(E.ROLES.COORDINATOR), addAdvisor);
router.delete('/:email', requireAuth, requireRole(E.ROLES.COORDINATOR), removeAdvisor);

export default router;
