// Main /api router. Mount each feature router here, e.g. router.use('/auth', authRoutes).
import { Router } from 'express';
import mongoose from 'mongoose';
import authRoutes from './authRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import userRoutes from './userRoutes.js';
import advisorRoutes from './advisorRoutes.js';
import termRoutes from './termRoutes.js';
import scheduleGroupRoutes from './scheduleGroupRoutes.js';
const router = Router();

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

// GET /api/health: quick check that the server and the database are up.
router.get('/health', (req, res) => {
  res.json({ status: 'ok', db: DB_STATES[mongoose.connection.readyState] || 'unknown' });
});

router.use('/auth', authRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);
router.use('/advisors', advisorRoutes);
router.use('/terms', termRoutes);
router.use('/schedule-groups', scheduleGroupRoutes);
export default router;
