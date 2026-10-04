import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getSelectedStudentAcademicHistory,
  lookupStudentById,
  searchStudents,
} from '../controllers/studentController.js';

const router = Router();
const requireAcademicStaff = [requireAuth, requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR)];

router.get('/search', ...requireAcademicStaff, searchStudents);
router.get('/lookup', ...requireAcademicStaff, lookupStudentById);
router.get('/:id/academic-history', ...requireAcademicStaff, getSelectedStudentAcademicHistory);

export default router;
