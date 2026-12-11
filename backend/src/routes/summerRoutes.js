// Summer course registration (Sprint 3 extra feature), mounted at /api/summer.
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  assignSummerClasses, cancelOffering, changeDeadline, confirmOffering, confirmPayment, createOffering, getAdminOptions,
  getCourseInstructors, getMine, getOffering, getRounds, payBalance, recordSummerResults, register, remindUnpaid, setRegistration, updateOffering, withdraw,
} from '../controllers/summerController.js';

const router = Router();
const admin = [requireAuth, requireRole(E.ROLES.ADMINISTRATOR)];
const staff = [requireAuth, requireRole(E.ROLES.ADMINISTRATOR, E.ROLES.COORDINATOR)];
const student = [requireAuth, requireRole(E.ROLES.STUDENT)];

// Administrator and Coordinator: the rounds with their courses, one course with its students, and their classes.
router.get('/admin/rounds', ...staff, getRounds);
router.get('/admin/offerings/:id', ...staff, getOffering);
router.post('/admin/offerings/:id/assign-classes', ...staff, assignSummerClasses);

// Administrator: round deadlines, add and change courses, close registration, confirm or cancel (with refunds), results.
router.patch('/admin/terms/:termId/rounds/:round', ...admin, changeDeadline);
router.get('/admin/options', ...admin, getAdminOptions);
router.get('/admin/courses/:courseId/instructors', ...admin, getCourseInstructors);
router.post('/admin/offerings', ...admin, createOffering);
router.patch('/admin/offerings/:id', ...admin, updateOffering);
router.post('/admin/offerings/:id/registration', ...admin, setRegistration);
router.post('/admin/offerings/:id/confirm', ...admin, confirmOffering);
router.post('/admin/offerings/:id/cancel', ...admin, cancelOffering);
router.post('/admin/offerings/:id/remind', ...admin, remindUnpaid);
router.post('/admin/offerings/:id/results', ...admin, recordSummerResults);

// Student (normal or advising): eligible courses by round, register with the deposit, pay the rest, withdraw.
router.get('/mine', ...student, getMine);
router.post('/registrations', ...student, register);
router.post('/registrations/:id/pay', ...student, payBalance);
router.post('/registrations/:id/confirm-payment', ...student, confirmPayment);
router.post('/registrations/:id/withdraw', ...student, withdraw);

export default router;
