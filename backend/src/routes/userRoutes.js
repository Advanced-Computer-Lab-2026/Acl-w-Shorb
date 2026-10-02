import { Router } from 'express';
import { getMyProfile , searchStudents } from '../controllers/userController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);

// Student search autocomplete endpoint for Staff/Advisors
router.get('/search', requireAuth, searchStudents);

export default router;
