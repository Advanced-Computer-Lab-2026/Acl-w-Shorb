import express from 'express';
import { getStudents, getStudentById } from '../controllers/userController.js';
import { protect, isAdminOrCoordinator } from '../middleware/auth.js';

const router = express.Router();

/**
 * @route   GET /api/students
 * @desc    Get list of students with search and filter (Req 6, 7, 8)
 * @access  Protected (Coordinator, Administrator)
 */
router.get('/', protect, isAdminOrCoordinator, getStudents);

/**
 * @route   GET /api/students/:id
 * @desc    Get full details for a specific student (Req 9)
 * @access  Protected (Coordinator, Administrator)
 */
router.get('/:id', protect, isAdminOrCoordinator, getStudentById);

export default router;
