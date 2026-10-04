import { Router } from 'express';
import { getCourseDetails } from '../controllers/offeringController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/:termId/courses/:courseId', requireAuth, getCourseDetails);

export default router;