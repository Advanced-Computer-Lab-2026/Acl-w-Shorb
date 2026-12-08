import api from './axios';

// Advisor: Office Hour Slots
export const appointmentApi = {
  // Slots
  createSlot: (data) => api.post('/appointments/slots', data),
  getMySlots: (params) => api.get('/appointments/slots', { params }),
  getSlotDetails: (slotId) => api.get(`/appointments/slots/${slotId}`),
  updateSlot: (slotId, data) => api.patch(`/appointments/slots/${slotId}`, data),
  publishSlot: (slotId) => api.patch(`/appointments/slots/${slotId}/publish`),
  cancelSlot: (slotId) => api.patch(`/appointments/slots/${slotId}/cancel`),

  // Student: Browse & Book
  getAvailableSlots: (params) => api.get('/appointments/slots/available', { params }),
  bookAppointment: (data) => api.post('/appointments/book', data),
  getMyAppointments: (params) => api.get('/appointments/mine', { params }),
  cancelMyAppointment: (appointmentId, reason) => api.patch(`/appointments/${appointmentId}/cancel`, { reason }),

  // QR Check-in
  checkIn: (qrCode) => api.post('/appointments/check-in', { qrCode }),
  resolveQrCode: (qrCode) => api.get(`/appointments/check-in/${encodeURIComponent(qrCode)}`),

  // Advisor: Queue & Serving
  getAdvisorAppointments: (params) => api.get('/appointments/advisor', { params }),
  getQueue: (params) => api.get('/appointments/queue', { params }),
  callNext: (data) => api.post('/appointments/queue/next', data),
  completeCurrent: (data) => api.post('/appointments/queue/complete', data),
  markNoShow: (data) => api.post('/appointments/queue/no-show', data),

  // Shared
  getAppointmentDetails: (appointmentId) => api.get(`/appointments/${appointmentId}`),
};

export default appointmentApi;