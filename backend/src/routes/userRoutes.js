import { Router } from 'express';
import * as E from '../constants/index.js';
import { getMyProfile, updateAccountStatus, searchStudents} from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.patch('/:id/status', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateAccountStatus);

// Student search autocomplete endpoint for Staff/Advisors
router.get('/search', requireAuth, searchStudents);

export default router;
