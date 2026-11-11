import api from './axios';

export const extraHoursApi = {
  listApproved: () => api.get('/extra-hours-requests/mine').then((response) => response.data),
  getApproved: (id) => api.get(`/extra-hours-requests/${encodeURIComponent(id)}`).then((response) => response.data),
  chooseSettlement: (id, option) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/settlement-choice`, { option }).then((response) => response.data),
  pay: (id, method) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/pay`, { method }).then((response) => response.data),
};
