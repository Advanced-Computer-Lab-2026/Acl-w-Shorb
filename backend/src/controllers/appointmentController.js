/**
 * Advising Desk Controller — REST endpoints for office hours, appointments, QR check-in, live queue.
 */
import mongoose from 'mongoose';
import httpError from '../utils/httpError.js';
import * as E from '../constants/index.js';
import {
  createOfficeHourSlot,
  updateOfficeHourSlot,
  publishOfficeHourSlot,
  cancelOfficeHourSlot,
  getAdvisorSlots,
  getPublishedSlotsForTerm,
  bookAppointment,
  cancelAppointment,
  getStudentAppointments,
  getAdvisorAppointments,
  checkInByQR,
  getLiveQueue,
  callNextStudent,
  markNoShow,
  getAppointmentById,
} from '../services/appointmentService.js';
import { OfficeHourSlot, Appointment, QueueEntry } from '../models/index.js';

/* ------------------------------------------------------------------ */
/* Advisor: Office Hour Slots                                         */
/* ------------------------------------------------------------------ */

export async function createSlotController(req, res, next) {
  try {
    const slot = await createOfficeHourSlot(req.user._id, req.body);
    const populated = await OfficeHourSlot.findById(slot._id)
      .populate('term', 'name season academicYear')
      .lean();
    res.status(201).json(populated);
  } catch (err) { next(err); }
}

export async function updateSlotController(req, res, next) {
  try {
    const { slotId } = req.params;
    const slot = await updateOfficeHourSlot(slotId, req.user._id, req.body);
    const populated = await OfficeHourSlot.findById(slot._id)
      .populate('term', 'name season academicYear')
      .lean();
    res.json(populated);
  } catch (err) { next(err); }
}

export async function publishSlotController(req, res, next) {
  try {
    const { slotId } = req.params;
    const slot = await publishOfficeHourSlot(slotId, req.user._id);
    const populated = await OfficeHourSlot.findById(slot._id)
      .populate('term', 'name season academicYear')
      .lean();
    res.json(populated);
  } catch (err) { next(err); }
}

export async function cancelSlotController(req, res, next) {
  try {
    const { slotId } = req.params;
    const slot = await cancelOfficeHourSlot(slotId, req.user._id);
    res.json({ message: 'Slot cancelled', slot });
  } catch (err) { next(err); }
}

export async function getMySlotsController(req, res, next) {
  try {
    const { termId, status } = req.query;
    const slots = await getAdvisorSlots(req.user._id, termId, { status });
    res.json(slots);
  } catch (err) { next(err); }
}

export async function getSlotDetailsController(req, res, next) {
  try {
    const { slotId } = req.params;
    const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: req.user._id })
      .populate('term', 'name season academicYear termStart termEnd')
      .lean();
    if (!slot) throw httpError(404, 'Slot not found');
    res.json(slot);
  } catch (err) { next(err); }
}

/* ------------------------------------------------------------------ */
/* Student: Browse & Book                                             */
/* ------------------------------------------------------------------ */

export async function getAvailableSlotsController(req, res, next) {
  try {
    const { termId, day } = req.query;
    if (!termId) throw httpError(400, 'termId is required');
    if (!mongoose.isValidObjectId(termId)) throw httpError(400, 'Invalid termId');
    const slots = await getPublishedSlotsForTerm(termId, { day, studentId: req.user._id });
    res.json(slots);
  } catch (err) { next(err); }
}

export async function bookAppointmentController(req, res, next) {
  const { slotId, studentNote } = req.body || {};
  if (!slotId) return next(httpError(400, 'slotId is required'));
  if (studentNote !== undefined && typeof studentNote !== 'string') return next(httpError(400, 'studentNote must be text'));
  if (studentNote?.length > 1000) return next(httpError(400, 'The reason can be at most 1000 characters'));

  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const appointment = await bookAppointment(req.user._id, slotId, studentNote, { session });
    await session.commitTransaction();
    // Read it back after the commit: before that, a read outside the transaction does not see it.
    res.status(201).json(await getAppointmentById(appointment._id));
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    // Another booking for the same slot committed first (bookAppointment writes to the slot to force this).
    if (err.hasErrorLabel?.('TransientTransactionError')) {
      return next(httpError(409, 'Someone else booked this slot at the same moment. Please try again.'));
    }
    next(err);
  } finally {
    await session.endSession();
  }
}

export async function getMyAppointmentsController(req, res, next) {
  try {
    const { termId, status } = req.query;
    const appointments = await getStudentAppointments(req.user._id, termId, { status });
    res.json(appointments);
  } catch (err) { next(err); }
}

export async function cancelMyAppointmentController(req, res, next) {
  try {
    const { appointmentId } = req.params;
    const { reason } = req.body;
    const appointment = await cancelAppointment(appointmentId, req.user._id, reason);
    res.json({ message: 'Appointment cancelled', appointment });
  } catch (err) { next(err); }
}

/* ------------------------------------------------------------------ */
/* QR Check-in (Student)                                              */
/* ------------------------------------------------------------------ */

export async function checkInController(req, res, next) {
  try {
    const { qrCode } = req.body;
    if (!qrCode) throw httpError(400, 'qrCode is required');
    const result = await checkInByQR(qrCode, req.user._id);
    res.json(result);
  } catch (err) { next(err); }
}

export async function checkInByQRCodeParam(req, res, next) {
  try {
    const { qrCode } = req.params;
    if (!qrCode) throw httpError(400, 'qrCode is required');

    const appointment = await getAppointmentById(
      (await Appointment.findOne({ qrCode }).select('_id').lean())?._id
    );

    if (!appointment) {
      throw httpError(404, 'Invalid QR code');
    }

    // Return appointment details so frontend can redirect to check-in page
    res.json({
      qrCode: appointment.qrCode,
      appointmentId: appointment._id,
      slotId: appointment.slot?._id,
      appointmentDate: appointment.appointmentDate,
    });
  } catch (err) { next(err); }
}

/* ------------------------------------------------------------------ */
/* Advisor: Live Queue & Now Serving                                  */
/* ------------------------------------------------------------------ */

export async function getAdvisorAppointmentsController(req, res, next) {
  try {
    const { termId, date, status } = req.query;
    const appointments = await getAdvisorAppointments(req.user._id, termId, { date, status });
    res.json(appointments);
  } catch (err) { next(err); }
}

export async function getQueueController(req, res, next) {
  try {
    const { slotId, date } = req.query;
    if (!slotId || !date) throw httpError(400, 'slotId and date are required');
    if (!mongoose.isValidObjectId(slotId)) throw httpError(400, 'Invalid slotId');
    const ownsSlot = await OfficeHourSlot.exists({ _id: slotId, advisor: req.user._id });
    if (!ownsSlot) throw httpError(403, 'Not authorized to view this queue');
    const queue = await getLiveQueue(slotId, date);
    res.json(queue);
  } catch (err) { next(err); }
}

export async function callNextController(req, res, next) {
  try {
    const { slotId, date } = req.body;
    if (!slotId || !date) throw httpError(400, 'slotId and date are required');
    const result = await callNextStudent(slotId, date, req.user._id);
    res.json(result);
  } catch (err) { next(err); }
}

export async function markNoShowController(req, res, next) {
  try {
    const { slotId, date, appointmentId } = req.body;
    if (!slotId || !date || !appointmentId) throw httpError(400, 'slotId, date, and appointmentId are required');
    const appointment = await markNoShow(slotId, date, req.user._id, appointmentId);
    res.json({ message: 'Student marked as no-show', appointment });
  } catch (err) { next(err); }
}

export async function completeCurrentController(req, res, next) {
  try {
    const { slotId, date, advisorNote } = req.body;
    if (!slotId || !date) throw httpError(400, 'slotId and date are required');
    // This is same as callNext but without calling the next student
    const appointmentDay = new Date(date);
    if (Number.isNaN(appointmentDay.getTime())) throw httpError(400, 'date must be valid');
    const dayStart = new Date(appointmentDay);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(appointmentDay);
    dayEnd.setHours(23, 59, 59, 999);

    const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: req.user._id });
    if (!slot) throw httpError(404, 'Slot not found or not yours');

    const currentlyServing = await QueueEntry.findOne({
      slot: slotId,
      appointmentDate: { $gte: dayStart, $lte: dayEnd },
      status: 'serving',
    });

    if (currentlyServing) {
      currentlyServing.status = 'completed';
      currentlyServing.servedAt = new Date();
      if (advisorNote) currentlyServing.advisorNote = advisorNote;
      await currentlyServing.save();

      const apt = await Appointment.findById(currentlyServing.appointment);
      if (apt) {
        apt.status = E.APPOINTMENT_STATUS.COMPLETED;
        apt.completedAt = new Date();
        if (advisorNote) apt.advisorNote = advisorNote;
        await apt.save();

        req.app.get('io')?.to(`student:${apt.student}`).emit('appointment:status', {
          appointmentId: apt._id,
          status: E.APPOINTMENT_STATUS.COMPLETED,
        });
      }

      const event = {
        type: 'appointment_completed',
        slotId,
        date: appointmentDay.toISOString().slice(0, 10),
        appointmentId: currentlyServing.appointment,
      };
      req.app.get('io')?.to(`advisor:${req.user._id}`).emit('queue:updated', event);
      req.app.get('io')?.to(`queue:${slotId}:${event.date}`).emit('queue:updated', event);
    }

    res.json({ message: 'Current appointment completed', served: currentlyServing?.appointment || null });
  } catch (err) { next(err); }
}

/* ------------------------------------------------------------------ */
/* Shared: Appointment Details                                        */
/* ------------------------------------------------------------------ */

export async function getAppointmentDetailsController(req, res, next) {
  try {
    const { appointmentId } = req.params;
    const appointment = await getAppointmentById(appointmentId);
    if (!appointment) throw httpError(404, 'Appointment not found');

    // Authorization: student owns it, or advisor owns the slot
    const isStudent = String(appointment.student._id) === String(req.user._id);
    const isAdvisor = String(appointment.slot?.advisor?._id) === String(req.user._id);
    const isCoordinator = req.user.role === E.ROLES.COORDINATOR;

    if (!isStudent && !isAdvisor && !isCoordinator) {
      throw httpError(403, 'Not authorized to view this appointment');
    }

    res.json(appointment);
  } catch (err) { next(err); }
}