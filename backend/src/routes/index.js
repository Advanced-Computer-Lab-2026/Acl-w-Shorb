<<<<<<< HEAD
=======
// Main /api router. Mount each feature router here, e.g. router.use('/auth', authRoutes).
>>>>>>> 01ae104134fb6683d1e6f2f02377e9d99b17f167
import { Router } from 'express';
import mongoose from 'mongoose';
import authRoutes from './authRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import userRoutes from './userRoutes.js';
import advisorRoutes from './advisorRoutes.js';
<<<<<<< HEAD
import studentRoutes from './routes/studentRoutes.js'; // Added from feature branch

=======
import studentRoutes from './studentRoutes.js';
>>>>>>> 01ae104134fb6683d1e6f2f02377e9d99b17f167
const router = Router();

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

router.get('/health', (req, res) => {
  res.json({ status: 'ok', db: DB_STATES[mongoose.connection.readyState] || 'unknown' });
});

router.use('/auth', authRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);
router.use('/advisors', advisorRoutes);
<<<<<<< HEAD
router.use('/students', studentRoutes); // Integrated Student Management

=======
router.use('/students', studentRoutes);
>>>>>>> 01ae104134fb6683d1e6f2f02377e9d99b17f167
export default router;
