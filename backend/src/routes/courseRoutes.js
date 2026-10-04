import { Router } from 'express';
import * as E from '../constants/index.js';
import { createCourse } from '../controllers/courseController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.post('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), createCourse);

export default router;
