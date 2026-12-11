// Main /api router. Mount each feature router here, e.g. router.use('/auth', authRoutes).
import { Router } from 'express';
import mongoose from 'mongoose';
import extraHoursRoutes from './extraHoursRoutes.js';
import authRoutes from './authRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import userRoutes from './userRoutes.js';
import scheduleRoutes from './scheduleRoutes.js';
import advisorRoutes from './advisorRoutes.js';
import swapRequestRoutes from './swapRequestRoutes.js';
import slotChangeRequestRoutes from './slotChangeRequestRoutes.js';
import termRoutes from './termRoutes.js';
import scheduleGroupRoutes from './scheduleGroupRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import academicRecordRoutes from './academicRecordRoutes.js';
import swapRoutes from './swapRoutes.js';
import studentRoutes from './studentRoutes.js';
import courseOfferingRoutes from './courseOfferingRoutes.js';
import courseRoutes from './courseRoutes.js';
import extraHoursRequestRoutes from './extraHoursRequestRoutes.js';
import financialRecordRoutes from './financialRecordRoutes.js';
import calendarRoutes from './calendarRoutes.js';
import graduationPlanRoutes from './graduationPlanRoutes.js';
import exitExamRequestRoutes from './exitExamRequestRoutes.js';
import mandatoryRemovalRoutes from './mandatoryRemovalRoutes.js';
import scheduleActivityRoutes from './scheduleActivityRoutes.js';
import summerRoutes from './summerRoutes.js';
import whatsappRoutes from './whatsappRoutes.js';
import appointmentRoutes from './appointmentRoutes.js';
import bachelorRoutes from './bachelorRoutes.js';
const router = Router();

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

// GET /api/health: quick check that the server and the database are up.
router.get('/health', (req, res) => {
  res.json({ status: 'ok', db: DB_STATES[mongoose.connection.readyState] || 'unknown' });
});

router.use('/auth', authRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);
router.use('/schedule', scheduleRoutes);
router.use('/schedule-activity', scheduleActivityRoutes);
router.use('/summer', summerRoutes);
router.use('/offerings', offeringRoutes);
router.use('/academicRecord', academicRecordRoutes);
router.use('/advisors', advisorRoutes);
router.use('/swap-requests', swapRequestRoutes);
router.use('/slot-change-requests', slotChangeRequestRoutes);
router.use('/terms', termRoutes);
router.use('/schedule-groups', scheduleGroupRoutes);
router.use('/swaps', swapRoutes);
router.use('/students', studentRoutes);
router.use('/course-offerings', courseOfferingRoutes);
router.use('/courses', courseRoutes);
// Student settlement routes must precede package 17's generic /:id route.
router.use('/extra-hours-requests', extraHoursRequestRoutes);
router.use('/extra-hours-requests', extraHoursRoutes);
router.use('/financial-records', financialRecordRoutes);
router.use('/calendar', calendarRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/graduation-plans', graduationPlanRoutes);
router.use('/exit-exam-requests', exitExamRequestRoutes);
router.use('/mandatory-course-removal-requests', mandatoryRemovalRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/bachelor', bachelorRoutes); // Sprint 3 bachelor topics (Bachleor.md)
export default router;
