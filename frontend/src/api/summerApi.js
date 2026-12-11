// Summer course registration (Sprint 3 extra feature). Every call returns the response data.
import api from './axios';

const data = (request) => request.then((response) => response.data);

export const summerApi = {
  // Administrator
  options: (config) => data(api.get('/summer/admin/options', config)),
  list: (config) => data(api.get('/summer/admin/offerings', config)),
  get: (id, config) => data(api.get(`/summer/admin/offerings/${id}`, config)),
  create: (body) => data(api.post('/summer/admin/offerings', body)),
  confirm: (id) => data(api.post(`/summer/admin/offerings/${id}/confirm`)),
  cancel: (id, reason) => data(api.post(`/summer/admin/offerings/${id}/cancel`, { reason })),
  // Student
  mine: (config) => data(api.get('/summer/mine', config)),
  register: (summerOfferingId, method) => data(api.post('/summer/registrations', { summerOfferingId, method })),
  payBalance: (id, method) => data(api.post(`/summer/registrations/${id}/pay`, { method })),
  confirmPayment: (id, cancelled = false) => data(api.post(`/summer/registrations/${id}/confirm-payment`, { cancelled })),
  withdraw: (id) => data(api.post(`/summer/registrations/${id}/withdraw`)),
};
