import { Router } from 'express';
import * as E from '../constants/index.js';
import { createCourse, listCourses, getCourse } from '../controllers/courseController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), listCourses);
router.get('/:id', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), getCourse);
router.post('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), createCourse);

export default router;
