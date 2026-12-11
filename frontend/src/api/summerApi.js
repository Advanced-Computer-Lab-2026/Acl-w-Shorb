// Summer course registration (Sprint 3 extra feature). Every call returns the response data.
import api from './axios';

const data = (request) => request.then((response) => response.data);

export const summerApi = {
  // Administrator; the Coordinator reads the rounds and courses and assigns classes
  rounds: (term, config) => data(api.get('/summer/admin/rounds', { ...config, params: term ? { term } : {} })),
  setDeadline: (termId, round, deadline) => data(api.patch(`/summer/admin/terms/${termId}/rounds/${round}`, { deadline })),
  options: (term, round, config) => data(api.get('/summer/admin/options', { ...config, params: { term, round } })),
  instructors: (courseId, config) => data(api.get(`/summer/admin/courses/${courseId}/instructors`, config)),
  get: (id, config) => data(api.get(`/summer/admin/offerings/${id}`, config)),
  create: (body) => data(api.post('/summer/admin/offerings', body)),
  update: (id, body) => data(api.patch(`/summer/admin/offerings/${id}`, body)),
  setRegistration: (id, open) => data(api.post(`/summer/admin/offerings/${id}/registration`, { open })),
  remind: (id) => data(api.post(`/summer/admin/offerings/${id}/remind`)),
  assignClasses: (id) => data(api.post(`/summer/admin/offerings/${id}/assign-classes`)),
  // results: [{ registrationId, result: 'passed' | 'failed' }], once the summer has ended
  saveResults: (id, results) => data(api.post(`/summer/admin/offerings/${id}/results`, { results })),
  confirm: (id) => data(api.post(`/summer/admin/offerings/${id}/confirm`)),
  cancel: (id, reason) => data(api.post(`/summer/admin/offerings/${id}/cancel`, { reason })),
  // Student
  mine: (config) => data(api.get('/summer/mine', config)),
  register: (summerOfferingId, method) => data(api.post('/summer/registrations', { summerOfferingId, method })),
  payBalance: (id, method) => data(api.post(`/summer/registrations/${id}/pay`, { method })),
  confirmPayment: (id, cancelled = false) => data(api.post(`/summer/registrations/${id}/confirm-payment`, { cancelled })),
  withdraw: (id) => data(api.post(`/summer/registrations/${id}/withdraw`)),
};
