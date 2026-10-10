import { Router, text } from 'express';
import * as E from '../constants/index.js';
import {
    createCourse, listCourses, getCourse, updateCourse, deleteCourse, restoreCourse,
} from '../controllers/courseController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { importCourses } from '../controllers/courseImportController.js';

const router = Router();

router.post('/import', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), text({ type: 'text/csv', limit: '1mb' }), importCourses);

router.get('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), listCourses);
router.get('/:id', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), getCourse);
router.post('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), createCourse);
router.patch('/:id', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateCourse);
router.delete('/:id', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), deleteCourse);
router.post('/:id/restore', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), restoreCourse);

export default router;
