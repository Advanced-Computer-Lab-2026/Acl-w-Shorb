/**
 * Advising Desk Service — Office hours, appointments, QR check-in, live queue.
 * Business logic for slot management, booking, check-in, queue operations.
 */
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { OfficeHourSlot, Appointment, QueueEntry } from '../models/index.js';
import { Student, Staff } from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import * as E from '../constants/index.js';
import { createNotification, notify } from './notificationService.js';
import httpError from '../utils/httpError.js';
import { addMinutes, startOfDay, endOfDay, isSameDay } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';

const CAIRO_TZ = 'Africa/Cairo';

// Socket.io instance (set by server.js after initialization)
let io = null;

export function setSocketIO(socketIO) {
  io = socketIO;
}

function emitToAdvisor(advisorId, event, data) {
  if (io) io.to(`advisor:${advisorId}`).emit(event, data);
}

function emitToQueue(slotId, date, event, data) {
  if (io) {
    const dateStr = new Date(date).toISOString().split('T')[0];
    io.to(`queue:${slotId}:${dateStr}`).emit(event, data);
  }
}

function emitToStudent(studentId, event, data) {
  if (io) io.to(`student:${studentId}`).emit(event, data);
}

function emitToAppointment(appointmentId, event, data) {
  if (io) io.to(`appointment:${appointmentId}`).emit(event, data);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function minutesToTime(m) {
  const h = Math.floor(m / 60).toString().padStart(2, '0');
  const min = (m % 60).toString().padStart(2, '0');
  return `${h}:${min}`;
}

function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function getSlotOccurrences(slot, termStart, termEnd) {
  /** Generate all dates this slot occurs within the term, respecting exceptions and recurrenceEndDate. */
  const occurrences = [];
  const dayMap = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  const targetDay = dayMap[slot.day];

  // Determine the effective end date (recurrenceEndDate or termEnd, whichever is earlier)
  const effectiveEnd = slot.recurrenceEndDate && new Date(slot.recurrenceEndDate) < termEnd
    ? startOfDay(new Date(slot.recurrenceEndDate))
    : termEnd;

  // Build a set of exception dates (normalized to date-only strings for comparison)
  const exceptionDates = new Set(
    (slot.exceptions || []).map(ex => startOfDay(new Date(ex.date)).toISOString().split('T')[0])
  );

  let current = new Date(termStart);
  current = startOfDay(current);

  // Find first occurrence of the target day
  while (current.getDay() !== targetDay) {
    current.setDate(current.getDate() + 1);
  }

  while (current <= effectiveEnd) {
    const dateKey = current.toISOString().split('T')[0];
    if (!exceptionDates.has(dateKey)) {
      occurrences.push(new Date(current));
    }
    current.setDate(current.getDate() + 7);
  }

  return occurrences;
}

function generateQRCode() {
  return `APT-${randomUUID().slice(0, 8).toUpperCase()}`;
}

/* ------------------------------------------------------------------ */
/* Slot CRUD (Advisor)                                                */
/* ------------------------------------------------------------------ */

export async function createOfficeHourSlot(advisorId, data, { session = null } = {}) {
  const { term: termId, day, startTime, endTime, location, capacity, recurrenceEndDate, exceptions } = data;

  const term = await AcademicTerm.findById(termId).session(session);
  if (!term) throw new Error('Academic term not found');

  const startMinute = timeToMinutes(startTime);
  const endMinute = timeToMinutes(endTime);

  if (startMinute >= endMinute) throw new Error('Start time must be before end time');
  if (endMinute - startMinute < 30) throw new Error('Slot must be at least 30 minutes');
  if (endMinute - startMinute > 240) throw new Error('Slot cannot exceed 4 hours');

  // Verify advisor is in advising system
  const advisor = await Staff.findById(advisorId).session(session);
  if (!advisor || !advisor.advising?.isMember) throw new Error('You are not in the advising system');

  // Check for overlapping slots on the same day
  const overlapping = await OfficeHourSlot.findOne({
    advisor: advisorId,
    term: termId,
    day,
    status: E.APPOINTMENT_SLOT_STATUS.PUBLISHED,
    $or: [
      { startMinute: { $lt: endMinute }, endMinute: { $gt: startMinute } },
    ],
  }).session(session);

  if (overlapping) throw new Error('You already have a published slot overlapping this time');

  const slotData = {
    advisor: advisorId,
    term: termId,
    day,
    startMinute,
    endMinute,
    location: location?.trim(),
    capacity: Math.min(Math.max(capacity || 1, 1), 20),
    status: E.APPOINTMENT_SLOT_STATUS.DRAFT,
    createdBy: advisorId,
  };

  if (recurrenceEndDate) slotData.recurrenceEndDate = new Date(recurrenceEndDate);
  if (exceptions && Array.isArray(exceptions)) slotData.exceptions = exceptions;

  const slot = await OfficeHourSlot.create([slotData], { session });

  return slot[0];
}

export async function updateOfficeHourSlot(slotId, advisorId, data, { session = null } = {}) {
  const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: advisorId }).session(session);
  if (!slot) throw new Error('Slot not found or not yours');

  if (slot.status === E.APPOINTMENT_SLOT_STATUS.PUBLISHED) {
    throw new Error('Cannot modify a published slot. Cancel and create a new one.');
  }

  const { day, startTime, endTime, location, capacity, recurrenceEndDate, exceptions } = data;

  if (day) slot.day = day;
  if (startTime) slot.startMinute = timeToMinutes(startTime);
  if (endTime) slot.endMinute = timeToMinutes(endTime);
  if (location !== undefined) slot.location = location.trim();
  if (capacity) slot.capacity = Math.min(Math.max(capacity, 1), 20);
  if (recurrenceEndDate !== undefined) slot.recurrenceEndDate = recurrenceEndDate ? new Date(recurrenceEndDate) : null;
  if (exceptions !== undefined && Array.isArray(exceptions)) slot.exceptions = exceptions;
  slot.updatedBy = advisorId;

  if (slot.startMinute >= slot.endMinute) throw new Error('Start time must be before end time');

  await slot.save({ session });
  return slot;
}

export async function publishOfficeHourSlot(slotId, advisorId, { session = null } = {}) {
  const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: advisorId }).session(session);
  if (!slot) throw new Error('Slot not found or not yours');

  if (slot.status === E.APPOINTMENT_SLOT_STATUS.PUBLISHED) {
    throw new Error('Slot is already published');
  }

  slot.status = E.APPOINTMENT_SLOT_STATUS.PUBLISHED;
  slot.publishedAt = new Date();
  slot.updatedBy = advisorId;

  await slot.save({ session });
  return slot;
}

export async function cancelOfficeHourSlot(slotId, advisorId, { session = null } = {}) {
  const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: advisorId }).session(session);
  if (!slot) throw new Error('Slot not found or not yours');

  if (slot.status === E.APPOINTMENT_SLOT_STATUS.CANCELLED) {
    throw new Error('Slot is already cancelled');
  }

  // If published, cancel all booked appointments
  if (slot.status === E.APPOINTMENT_SLOT_STATUS.PUBLISHED) {
    const appointments = await Appointment.find({
      slot: slotId,
      status: { $in: [E.APPOINTMENT_STATUS.BOOKED, E.APPOINTMENT_STATUS.CHECKED_IN] },
    }).session(session);

    for (const apt of appointments) {
      await cancelAppointment(apt._id, advisorId, 'Advisor cancelled the office-hour slot', { session });
    }
  }

  slot.status = E.APPOINTMENT_SLOT_STATUS.CANCELLED;
  slot.updatedBy = advisorId;
  await slot.save({ session });
  return slot;
}

export async function getAdvisorSlots(advisorId, termId, { status } = {}) {
  const filter = { advisor: advisorId };
  if (termId) filter.term = termId;
  if (status) filter.status = status;

  return OfficeHourSlot.find(filter)
    .populate('term', 'name season academicYear')
    .sort({ day: 1, startMinute: 1 })
    .lean();
}

export async function getPublishedSlotsForTerm(termId, { day, studentId } = {}) {
  const filter = {
    term: termId,
    status: E.APPOINTMENT_SLOT_STATUS.PUBLISHED,
  };
  if (day) filter.day = day;

  const slots = await OfficeHourSlot.find(filter)
    .populate('advisor', 'fullName email title department')
    .populate('term', 'name season academicYear')
    .sort({ day: 1, startMinute: 1 })
    .lean();

  // If studentId provided, check which slots they already have appointments in
  if (studentId) {
    const appointments = await Appointment.find({
      student: studentId,
      term: termId,
      status: { $in: [E.APPOINTMENT_STATUS.BOOKED, E.APPOINTMENT_STATUS.CHECKED_IN] },
    }).select('slot').lean();

    const bookedSlotIds = new Set(appointments.map(a => String(a.slot)));
    return slots.map(slot => ({
      ...slot,
      isBooked: bookedSlotIds.has(String(slot._id)),
    }));
  }

  return slots;
}

/* ------------------------------------------------------------------ */
/* Appointment Booking (Student)                                      */
/* ------------------------------------------------------------------ */

export async function bookAppointment(studentId, slotId, studentNote, { session = null } = {}) {
  const student = await Student.findById(studentId).session(session);
  if (!student) throw new Error('Student not found');
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw new Error('Only advising students can book appointments');
  }
  if (student.accountStatus !== E.ACCOUNT_STATUS.ACTIVE) {
    throw new Error('Your account is not active');
  }

  const slot = await OfficeHourSlot.findById(slotId).session(session);
  if (!slot) throw new Error('Office-hour slot not found');
  if (slot.status !== E.APPOINTMENT_SLOT_STATUS.PUBLISHED) {
    throw new Error('This slot is not available for booking');
  }

  // Find the next occurrence date
  const term = await AcademicTerm.findById(slot.term).session(session);
  if (!term) throw new Error('Term not found');

  const now = new Date();
  const occurrences = getSlotOccurrences(slot, term.termStart, term.termEnd);
  const nextOccurrence = occurrences.find(d => d >= startOfDay(now));

  if (!nextOccurrence) throw new Error('No upcoming occurrences for this slot');

  const appointmentDate = nextOccurrence;

  // Check if student already has an appointment for this slot on this date
  const existing = await Appointment.findOne({
    student: studentId,
    slot: slotId,
    appointmentDate: { $gte: startOfDay(appointmentDate), $lte: endOfDay(appointmentDate) },
    status: { $in: [E.APPOINTMENT_STATUS.BOOKED, E.APPOINTMENT_STATUS.CHECKED_IN] },
  }).session(session);

  if (existing) throw new Error('You already have an appointment for this slot on that date');

  // Check capacity for this date
  const bookedCount = await Appointment.countDocuments({
    slot: slotId,
    appointmentDate: { $gte: startOfDay(appointmentDate), $lte: endOfDay(appointmentDate) },
    status: { $in: [E.APPOINTMENT_STATUS.BOOKED, E.APPOINTMENT_STATUS.CHECKED_IN, E.APPOINTMENT_STATUS.SERVING] },
  }).session(session);

  if (bookedCount >= slot.capacity) throw new Error('This slot is full for the selected date');

  // Check if student has another appointment at the same time on the same day
  const conflict = await Appointment.findOne({
    student: studentId,
    appointmentDate: { $gte: startOfDay(appointmentDate), $lte: endOfDay(appointmentDate) },
    status: { $in: [E.APPOINTMENT_STATUS.BOOKED, E.APPOINTMENT_STATUS.CHECKED_IN, E.APPOINTMENT_STATUS.SERVING] },
  }).populate('slot').session(session);

  if (conflict && conflict.slot.day === slot.day &&
      !(slot.endMinute <= conflict.slot.startMinute || slot.startMinute >= conflict.slot.endMinute)) {
    throw new Error('You have another appointment at the same time');
  }

  const qrCode = generateQRCode();
  const appointment = await Appointment.create([{
    slot: slotId,
    student: studentId,
    term: slot.term,
    appointmentDate,
    qrCode,
    status: E.APPOINTMENT_STATUS.BOOKED,
    studentNote: studentNote?.trim(),
    bookedAt: new Date(),
  }], { session });

  // Notify student
  await createNotification({
    recipient: studentId,
    type: E.NOTIFICATION_TYPES.APPOINTMENT_BOOKED,
    title: 'Appointment booked',
    message: `You booked an appointment with ${slot.advisor?.fullName || 'your advisor'} on ${formatInTimeZone(appointmentDate, CAIRO_TZ, 'EEEE, MMMM d, yyyy')} at ${minutesToTime(slot.startMinute)}.`,
    entity: { kind: 'Appointment', id: appointment[0]._id },
    link: `/student/appointments/${appointment[0]._id}`,
    dedupeKey: `appointment-booked:${appointment[0]._id}`,
  }, { session });

  // Notify advisor
  await notify(E.NOTIFICATION_TYPES.ADVISOR_ASSIGNED_STUDENT, {
    studentId,
    advisorId: slot.advisor,
    entity: { kind: 'Appointment', id: appointment[0]._id },
    occurrence: 'once',
  }, { session });

  return appointment[0];
}

export async function cancelAppointment(appointmentId, userId, reason, { session = null } = {}) {
  const appointment = await Appointment.findById(appointmentId)
    .populate('slot', 'advisor')
    .session(session);
  if (!appointment) throw new Error('Appointment not found');

  const isStudent = String(appointment.student) === String(userId);
  const advisorId = appointment.slot?.advisor;
  const isAdvisor = advisorId && String(advisorId) === String(userId);

  if (!isStudent && !isAdvisor) throw new Error('Not authorized to cancel this appointment');

  if (appointment.status === E.APPOINTMENT_STATUS.CANCELLED) {
    throw new Error('Appointment already cancelled');
  }
  if (appointment.status === E.APPOINTMENT_STATUS.COMPLETED) {
    throw new Error('Cannot cancel a completed appointment');
  }
  if (appointment.status === E.APPOINTMENT_STATUS.NO_SHOW) {
    throw new Error('Cannot cancel a no-show appointment');
  }

  const previousStatus = appointment.status;
  appointment.status = E.APPOINTMENT_STATUS.CANCELLED;
  appointment.cancelledAt = new Date();
  appointment.cancelledBy = userId;
  if (reason) appointment.advisorNote = reason;

  await appointment.save({ session });

  // Remove from queue if checked in
  if (previousStatus === E.APPOINTMENT_STATUS.CHECKED_IN || previousStatus === E.APPOINTMENT_STATUS.SERVING) {
    await QueueEntry.findOneAndDelete({ appointment: appointmentId }).session(session);
    // Recalculate queue positions
    await recalculateQueue(appointment.slot, appointment.appointmentDate, { session });
  }

  // Notify the other party
  const otherPartyId = isStudent ? advisorId : appointment.student;
  await createNotification({
    recipient: otherPartyId,
    type: E.NOTIFICATION_TYPES.APPOINTMENT_CANCELLED,
    title: 'Appointment cancelled',
    message: `${isStudent ? 'The student' : 'Your advisor'} cancelled your appointment for ${formatInTimeZone(appointment.appointmentDate, CAIRO_TZ, 'EEEE, MMMM d, yyyy')}.`,
    entity: { kind: 'Appointment', id: appointmentId },
    link: isStudent ? '/advisor/office-hours' : '/student/appointments',
    dedupeKey: `appointment-cancelled:${appointmentId}:${otherPartyId}`,
  }, { session });

  // Emit socket events
  const dateStr = appointment.appointmentDate.toISOString().split('T')[0];
  if (advisorId) {
    emitToQueue(appointment.slot, appointment.appointmentDate, 'queue:updated', {
      type: 'appointment_cancelled',
      appointmentId,
    });
    emitToAdvisor(advisorId, 'queue:updated', {
      type: 'appointment_cancelled',
      slotId: appointment.slot,
      date: dateStr,
      appointmentId,
    });
  }
  emitToStudent(appointment.student, 'appointment:status', {
    appointmentId,
    status: E.APPOINTMENT_STATUS.CANCELLED,
  });

  return appointment;
}

export async function getStudentAppointments(studentId, termId, { status } = {}) {
  const filter = { student: studentId };
  if (termId) filter.term = termId;
  if (status) filter.status = status;

  return Appointment.find(filter)
    .populate('slot', 'day startMinute endMinute location capacity advisor')
    .populate('term', 'name season academicYear')
    .populate({
      path: 'slot',
      populate: { path: 'advisor', select: 'fullName email title department' }
    })
    .sort({ appointmentDate: 1, 'slot.startMinute': 1 })
    .lean();
}

export async function getAdvisorAppointments(advisorId, termId, { date, status } = {}) {
  // First get advisor's slots for the term
  const slotFilter = { advisor: advisorId };
  if (termId) slotFilter.term = termId;

  const slots = await OfficeHourSlot.find(slotFilter).select('_id').lean();
  const slotIds = slots.map(s => s._id);

  const filter = { slot: { $in: slotIds } };
  if (status) filter.status = status;
  if (date) {
    const dayStart = startOfDay(new Date(date));
    const dayEnd = endOfDay(new Date(date));
    filter.appointmentDate = { $gte: dayStart, $lte: dayEnd };
  }

  return Appointment.find(filter)
    .populate('student', 'fullName studentId email major currentSemester')
    .populate('slot', 'day startMinute endMinute location capacity')
    .populate('term', 'name season academicYear')
    .sort({ appointmentDate: 1, 'slot.startMinute': 1, queuePosition: 1 })
    .lean();
}

/* ------------------------------------------------------------------ */
/* QR Check-in & Queue Management                                     */
/* ------------------------------------------------------------------ */

export async function checkInByQR(qrCode, studentId, { session = null } = {}) {
  const appointment = await Appointment.findOne({ qrCode })
    .populate({
      path: 'slot',
      select: 'day startMinute endMinute location capacity advisor',
      populate: { path: 'advisor', select: 'fullName email title department' },
    })
    .populate('student', 'fullName studentId')
    .session(session);
  if (!appointment) throw httpError(404, 'Invalid QR code');

  const { slot, student } = appointment;
  if (String(student._id) !== String(studentId)) {
    throw httpError(403, 'This QR code is not for you');
  }

  // The check-in page looks for a 400 with "already" to show "Already Checked In".
  if ([E.APPOINTMENT_STATUS.CHECKED_IN, E.APPOINTMENT_STATUS.SERVING].includes(appointment.status)) {
    throw httpError(400, 'You have already checked in for this appointment');
  }
  if (appointment.status !== E.APPOINTMENT_STATUS.BOOKED) {
    throw httpError(409, `Cannot check in: this appointment is ${appointment.status.replace('_', ' ')}`);
  }

  // Check-in is open from 30 minutes before the slot starts until 30 minutes after it ends
  const now = new Date();
  const dayStart = startOfDay(appointment.appointmentDate);
  const opensAt = addMinutes(dayStart, slot.startMinute - 30);
  const closesAt = addMinutes(dayStart, slot.endMinute + 30);

  if (now < opensAt) throw httpError(409, 'Check-in opens 30 minutes before your appointment time');
  if (now > closesAt) throw httpError(409, 'Check-in period has ended');

  // Get next queue position
  const lastEntry = await QueueEntry.findOne({
    slot: slot._id,
    appointmentDate: { $gte: dayStart, $lte: endOfDay(appointment.appointmentDate) },
  }).sort({ position: -1 }).session(session);

  const nextPosition = lastEntry ? lastEntry.position + 1 : 1;

  // Create queue entry
  const queueEntry = await QueueEntry.create([{
    slot: slot._id,
    appointment: appointment._id,
    student: student._id,
    appointmentDate: appointment.appointmentDate,
    position: nextPosition,
    status: 'waiting',
    joinedAt: new Date(),
  }], { session });

  // Update appointment
  appointment.status = E.APPOINTMENT_STATUS.CHECKED_IN;
  appointment.checkedInAt = new Date();
  appointment.queuePosition = nextPosition;
  appointment.checkedInBy = student._id;
  await appointment.save({ session });

  // The calendar day in Cairo. toISOString() would give the day before, because midnight in Cairo is still yesterday in UTC.
  const dateStr = formatInTimeZone(appointment.appointmentDate, CAIRO_TZ, 'yyyy-MM-dd');

  // Notify advisor (notify() would send NOW_SERVING to the student, so create it directly)
  await createNotification({
    recipient: slot.advisor._id,
    type: E.NOTIFICATION_TYPES.NOW_SERVING,
    title: 'Student checked in',
    message: `${student.fullName} (${student.studentId}) checked in. Queue position: ${nextPosition}.`,
    entity: { kind: 'Appointment', id: appointment._id },
    link: `/advisor/now-serving?slotId=${slot._id}&termId=${appointment.term}&date=${dateStr}`,
    dedupeKey: `appointment-checked-in:${appointment._id}`,
  }, { session });

  // Emit socket events for real-time updates
  emitToQueue(slot._id, dateStr, 'queue:updated', {
    type: 'student_checked_in',
    appointmentId: appointment._id,
    studentId: student._id,
    queuePosition: nextPosition,
  });
  emitToAdvisor(slot.advisor._id, 'queue:updated', {
    type: 'student_checked_in',
    slotId: slot._id,
    date: dateStr,
    appointmentId: appointment._id,
  });
  emitToStudent(student._id, 'appointment:status', {
    appointmentId: appointment._id,
    status: E.APPOINTMENT_STATUS.CHECKED_IN,
    queuePosition: nextPosition,
  });

  return {
    appointment,
    queueEntry: queueEntry[0],
    queuePosition: nextPosition,
  };
}

export async function getLiveQueue(slotId, date, { session = null } = {}) {
  const dayStart = startOfDay(new Date(date));
  const dayEnd = endOfDay(new Date(date));

  const entries = await QueueEntry.find({
    slot: slotId,
    appointmentDate: { $gte: dayStart, $lte: dayEnd },
    status: { $in: ['waiting', 'serving'] },
  })
    .populate({
      path: 'appointment',
      populate: { path: 'student', select: 'fullName studentId email major currentSemester' }
    })
    .sort({ position: 1 })
    .session(session)
    .lean();

  return entries;
}

export async function callNextStudent(slotId, date, advisorId, { session = null } = {}) {
  const dayStart = startOfDay(new Date(date));
  const dayEnd = endOfDay(new Date(date));
  const dateStr = new Date(date).toISOString().split('T')[0];

  // Verify advisor owns this slot
  const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: advisorId }).session(session);
  if (!slot) throw new Error('Slot not found or not yours');

  // Find current serving (if any) and mark completed
  const currentlyServing = await QueueEntry.findOne({
    slot: slotId,
    appointmentDate: { $gte: dayStart, $lte: dayEnd },
    status: 'serving',
  }).session(session);

  if (currentlyServing) {
    currentlyServing.status = 'completed';
    currentlyServing.servedAt = new Date();
    await currentlyServing.save({ session });

    const servingAppointment = await Appointment.findById(currentlyServing.appointment).session(session);
    if (servingAppointment) {
      servingAppointment.status = E.APPOINTMENT_STATUS.COMPLETED;
      servingAppointment.completedAt = new Date();
      await servingAppointment.save({ session });

      // Emit completion event
      emitToQueue(slotId, date, 'queue:updated', {
        type: 'appointment_completed',
        appointmentId: servingAppointment._id,
      });
      emitToStudent(servingAppointment.student, 'appointment:status', {
        appointmentId: servingAppointment._id,
        status: E.APPOINTMENT_STATUS.COMPLETED,
      });
    }
  }

  // Find next waiting
  const nextEntry = await QueueEntry.findOne({
    slot: slotId,
    appointmentDate: { $gte: dayStart, $lte: dayEnd },
    status: 'waiting',
  }).sort({ position: 1 }).session(session);

  if (!nextEntry) {
    // Emit queue empty event
    emitToQueue(slotId, date, 'queue:updated', {
      type: 'queue_empty',
    });
    return { served: currentlyServing ? currentlyServing.appointment : null, next: null };
  }

  // Update to serving
  nextEntry.status = 'serving';
  nextEntry.servedAt = new Date();
  await nextEntry.save({ session });

  const nextAppointment = await Appointment.findById(nextEntry.appointment).session(session);
  if (nextAppointment) {
    nextAppointment.status = E.APPOINTMENT_STATUS.SERVING;
    nextAppointment.servingAt = new Date();
    nextAppointment.servedBy = advisorId;
    await nextAppointment.save({ session });
  }

  // Recalculate positions for remaining waiting
  await recalculateQueue(slotId, date, { session });

  // Notify student
  await createNotification({
    recipient: nextEntry.student,
    type: E.NOTIFICATION_TYPES.NOW_SERVING,
    title: 'Your turn!',
    message: `Your advisor is ready to see you now.`,
    entity: { kind: 'Appointment', id: nextEntry.appointment },
    link: `/student/appointments/${nextEntry.appointment}`,
    dedupeKey: `now-serving:${nextEntry.appointment}`,
  }, { session });

  // Emit socket events for real-time updates
  emitToQueue(slotId, date, 'queue:updated', {
    type: 'now_serving',
    appointmentId: nextEntry.appointment,
    studentId: nextEntry.student,
    queuePosition: 1,
  });
  emitToAdvisor(advisorId, 'queue:updated', {
    type: 'now_serving',
    slotId,
    date: dateStr,
    appointmentId: nextEntry.appointment,
  });
  emitToStudent(nextEntry.student, 'appointment:status', {
    appointmentId: nextEntry.appointment,
    status: E.APPOINTMENT_STATUS.SERVING,
    queuePosition: 1,
  });
  emitToStudent(nextEntry.student, 'now_serving', {
    appointmentId: nextEntry.appointment,
  });

  return {
    served: currentlyServing ? currentlyServing.appointment : null,
    next: nextEntry.appointment,
  };
}

export async function markNoShow(slotId, date, advisorId, appointmentId, { session = null } = {}) {
  const slot = await OfficeHourSlot.findOne({ _id: slotId, advisor: advisorId }).session(session);
  if (!slot) throw new Error('Slot not found or not yours');

  const appointment = await Appointment.findOne({
    _id: appointmentId,
    slot: slotId,
    appointmentDate: { $gte: startOfDay(new Date(date)), $lte: endOfDay(new Date(date)) },
  }).session(session);

  if (!appointment) throw new Error('Appointment not found for this slot/date');
  if (appointment.status !== E.APPOINTMENT_STATUS.CHECKED_IN && appointment.status !== E.APPOINTMENT_STATUS.SERVING) {
    throw new Error('Can only mark no-show for checked-in or serving appointments');
  }
  const wasServing = appointment.status === E.APPOINTMENT_STATUS.SERVING;

  // Remove from queue
  await QueueEntry.findOneAndDelete({ appointment: appointmentId }).session(session);

  // Update appointment
  appointment.status = E.APPOINTMENT_STATUS.NO_SHOW;
  appointment.noShowAt = new Date();
  await appointment.save({ session });

  // Recalculate queue
  await recalculateQueue(slotId, date, { session });

  // Notify student
  await createNotification({
    recipient: appointment.student,
    type: E.NOTIFICATION_TYPES.APPOINTMENT_NO_SHOW,
    title: 'Marked as no-show',
    message: `You were marked as a no-show for your appointment on ${formatInTimeZone(appointment.appointmentDate, CAIRO_TZ, 'EEEE, MMMM d, yyyy')}.`,
    entity: { kind: 'Appointment', id: appointmentId },
    link: `/student/appointments`,
    dedupeKey: `appointment-no-show:${appointmentId}`,
  }, { session });

  // Emit socket events for real-time updates
  const dateStr = new Date(date).toISOString().split('T')[0];
  emitToQueue(slotId, date, 'queue:updated', {
    type: 'no_show',
    appointmentId,
  });
  emitToAdvisor(advisorId, 'queue:updated', {
    type: 'no_show',
    slotId,
    date: dateStr,
    appointmentId,
  });
  emitToStudent(appointment.student, 'appointment:status', {
    appointmentId,
    status: E.APPOINTMENT_STATUS.NO_SHOW,
  });

  if (wasServing) await callNextStudent(slotId, date, advisorId, { session });

  return appointment;
}

async function recalculateQueue(slotId, date, { session = null } = {}) {
  const dayStart = startOfDay(new Date(date));
  const dayEnd = endOfDay(new Date(date));

  const entries = await QueueEntry.find({
    slot: slotId,
    appointmentDate: { $gte: dayStart, $lte: dayEnd },
    status: 'waiting',
  }).sort({ position: 1 }).session(session);

  for (let i = 0; i < entries.length; i++) {
    if (entries[i].position !== i + 1) {
      entries[i].position = i + 1;
      await entries[i].save({ session });

      const apt = await Appointment.findById(entries[i].appointment).session(session);
      if (apt) {
        apt.queuePosition = i + 1;
        await apt.save({ session });
        emitToStudent(apt.student, 'appointment:status', {
          appointmentId: apt._id,
          status: E.APPOINTMENT_STATUS.CHECKED_IN,
          queuePosition: i + 1,
        });
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Reminders (called by notification job)                             */
/* ------------------------------------------------------------------ */

export async function generateAppointmentReminders(now = new Date()) {
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dayStart = startOfDay(tomorrow);
  const dayEnd = endOfDay(tomorrow);

  const appointments = await Appointment.find({
    appointmentDate: { $gte: dayStart, $lte: dayEnd },
    status: E.APPOINTMENT_STATUS.BOOKED,
    reminderSentAt: { $exists: false },
  })
    .populate('slot', 'advisor day startMinute endMinute location')
    .populate('student', 'fullName studentId email')
    .lean();

  for (const apt of appointments) {
    await createNotification({
      recipient: apt.student._id,
      type: E.NOTIFICATION_TYPES.APPOINTMENT_REMINDER,
      title: 'Appointment tomorrow',
      message: `Reminder: You have an appointment with ${apt.slot.advisor?.fullName || 'your advisor'} tomorrow at ${minutesToTime(apt.slot.startMinute)} in ${apt.slot.location || 'their office'}.`,
      entity: { kind: 'Appointment', id: apt._id },
      link: `/student/appointments/${apt._id}`,
      dedupeKey: `appointment-reminder:${apt._id}`,
    });
  }

  return appointments.length;
}

export async function getAppointmentById(appointmentId) {
  return Appointment.findById(appointmentId)
    .populate('slot', 'day startMinute endMinute location capacity advisor')
    .populate('student', 'fullName studentId email major currentSemester')
    .populate('term', 'name season academicYear')
    .populate({
      path: 'slot',
      populate: { path: 'advisor', select: 'fullName email title department' }
    })
    .lean();
}