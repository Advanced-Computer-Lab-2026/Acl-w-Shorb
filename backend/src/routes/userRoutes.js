import { Router } from 'express';
import * as E from '../constants/index.js';
import { getMyProfile, updateAccountStatus } from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.patch('/:id/status', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateAccountStatus);

export default router;