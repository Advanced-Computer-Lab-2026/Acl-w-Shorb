// /api/appointments — Advising Desk: office hours, appointments, QR check-in, live queue.
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  // Advisor: slots
  createSlotController,
  updateSlotController,
  publishSlotController,
  cancelSlotController,
  getMySlotsController,
  getSlotDetailsController,
  // Student: browse & book
  getAvailableSlotsController,
  bookAppointmentController,
  getMyAppointmentsController,
  cancelMyAppointmentController,
  // QR Check-in
  checkInController,
  checkInByQRCodeParam,
  // Advisor: queue & serving
  getAdvisorAppointmentsController,
  getQueueController,
  callNextController,
  markNoShowController,
  completeCurrentController,
  // Shared
  getAppointmentDetailsController,
} from '../controllers/appointmentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireAdvisingStudent } from '../controllers/slotChangeRequestController.js';

const router = Router();
router.use(requireAuth);

/* ------------------------------------------------------------------ */
/* Advisor: Office Hour Slots                                         */
/* ------------------------------------------------------------------ */
router.post('/slots', requireRole(E.ROLES.ADVISOR), createSlotController);
router.get('/slots', requireRole(E.ROLES.ADVISOR), getMySlotsController);
// Must stay above '/slots/:slotId', otherwise Express reads "available" as a slot ID.
router.get('/slots/available', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, getAvailableSlotsController);
router.get('/slots/:slotId', requireRole(E.ROLES.ADVISOR), getSlotDetailsController);
router.patch('/slots/:slotId', requireRole(E.ROLES.ADVISOR), updateSlotController);
router.patch('/slots/:slotId/publish', requireRole(E.ROLES.ADVISOR), publishSlotController);
router.patch('/slots/:slotId/cancel', requireRole(E.ROLES.ADVISOR), cancelSlotController);

/* ------------------------------------------------------------------ */
/* Student: Browse & Book                                             */
/* ------------------------------------------------------------------ */
router.post('/book', requireRole(E.ROLES.STUDENT), requireAdvisingStudent, bookAppointmentController);
router.get('/mine', requireRole(E.ROLES.STUDENT), getMyAppointmentsController);
router.patch('/:appointmentId/cancel', requireRole(E.ROLES.STUDENT), cancelMyAppointmentController);

/* ------------------------------------------------------------------ */
/* QR Check-in (Student)                                              */
/* ------------------------------------------------------------------ */
router.post('/check-in', requireRole(E.ROLES.STUDENT), checkInController);
router.get('/check-in/:qrCode', requireRole(E.ROLES.STUDENT), checkInByQRCodeParam);

/* ------------------------------------------------------------------ */
/* Advisor: Live Queue & Now Serving                                  */
/* ------------------------------------------------------------------ */
router.get('/advisor', requireRole(E.ROLES.ADVISOR), getAdvisorAppointmentsController);
router.get('/queue', requireRole(E.ROLES.ADVISOR), getQueueController);
router.post('/queue/next', requireRole(E.ROLES.ADVISOR), callNextController);
router.post('/queue/complete', requireRole(E.ROLES.ADVISOR), completeCurrentController);
router.post('/queue/no-show', requireRole(E.ROLES.ADVISOR), markNoShowController);

/* ------------------------------------------------------------------ */
/* Shared: Appointment Details                                        */
/* ------------------------------------------------------------------ */
router.get('/:appointmentId', requireRole(E.ROLES.STUDENT, E.ROLES.ADVISOR, E.ROLES.COORDINATOR), getAppointmentDetailsController);

export default router;