import api from './axios';

const base = '/extra-hours-requests';
export const extraHoursApi = {
  list: (params, signal) => api.get(base, { params, signal }).then((r) => r.data),
  detail: (id, signal) => api.get(`${base}/${id}`, { signal }).then((r) => r.data),
  options: (student, signal) => api.get(`${base}/options/${student}`, { signal }).then((r) => r.data),
  preview: (body, signal) => api.post(`${base}/preview`, body, { signal }).then((r) => r.data),
  create: (body) => api.post(base, body).then((r) => r.data),
  decide: (id, body) => api.post(`${base}/${id}/decision`, body).then((r) => r.data),
  withdraw: (id) => api.post(`${base}/${id}/withdraw`).then((r) => r.data),
};
