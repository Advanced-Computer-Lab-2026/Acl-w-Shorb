import { Router } from 'express';
import mongoose from 'mongoose';
import authRoutes from './authRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import userRoutes from './userRoutes.js';
import advisorRoutes from './advisorRoutes.js';
import termRoutes from './termRoutes.js';
import scheduleGroupRoutes from './scheduleGroupRoutes.js';
import offeringRoutes from './offeringRoutes.js';
import academicRecordRoutes from './academicRecordRoutes.js';
import swapRoutes from './swapRoutes.js';
import studentRoutes from './studentRoutes.js';

const router = Router();

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

router.get('/health', (req, res) => {
  res.json({ status: 'ok', db: DB_STATES[mongoose.connection.readyState] || 'unknown' });
});

router.use('/auth', authRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);
router.use('/advisors', advisorRoutes);
router.use('/terms', termRoutes);
router.use('/schedule-groups', scheduleGroupRoutes);
router.use('/swaps', swapRoutes);
router.use('/students', studentRoutes);

export default router;
