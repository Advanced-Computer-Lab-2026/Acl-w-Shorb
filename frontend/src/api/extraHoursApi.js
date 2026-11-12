import api from './axios';

export const extraHoursApi = {
  listApproved: () => api.get('/extra-hours-requests/mine').then((response) => response.data),
  getApproved: (id) => api.get(`/extra-hours-requests/${encodeURIComponent(id)}`).then((response) => response.data),
  chooseSettlement: (id, option) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/settlement-choice`, { option }).then((response) => response.data),
  confirmDeferral: (id) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/deferred-confirmation`).then((response) => response.data),
  pay: (id, method) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/pay`, { method }).then((response) => response.data),
  financialHistory: (id) => api.get(`/extra-hours-requests/${encodeURIComponent(id)}/financial-history`).then((response) => response.data),
  settlementDocument: (id, recordId, download = false) => api
    .get(`/extra-hours-requests/${encodeURIComponent(id)}/financial-records/${encodeURIComponent(recordId)}/document`, {
      params: download ? { download: 'true' } : undefined,
    })
    .then((response) => response.data),
};
