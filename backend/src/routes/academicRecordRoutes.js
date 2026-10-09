import { Router } from 'express';
import { getCurrentCourses } from '../controllers/academicRecordController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/:studentId/courses/current', requireAuth, getCurrentCourses);

export default router;