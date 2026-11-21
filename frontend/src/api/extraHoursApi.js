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
  listApproved: () => api.get('/extra-hours-requests/mine').then((response) => response.data),
  getApproved: (id) => api.get(`/extra-hours-requests/mine/${encodeURIComponent(id)}`).then((response) => response.data),
  chooseSettlement: (id, option) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/settlement-choice`, { option }).then((response) => response.data),
  confirmDeferral: (id) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/deferred-confirmation`).then((response) => response.data),
  // R91: wallet settles at once; gateway returns { payment: { status: 'redirect', checkoutUrl } } (Stripe Checkout).
  pay: (id, method) => api.post(`/extra-hours-requests/${encodeURIComponent(id)}/pay`, { method }).then((response) => response.data),
  // R91/R93: back from Stripe; the server reads the real outcome from Stripe. cancelled: the student left the page.
  confirmCardPayment: (id, recordId, cancelled = false) => api
    .post(`/extra-hours-requests/${encodeURIComponent(id)}/pay/confirm`, { recordId, ...(cancelled ? { cancelled: true } : {}) })
    .then((response) => response.data),
  paymentGateway: () => api.get('/extra-hours-requests/payment-gateway').then((response) => response.data),
  // R97: every payment attempt and deferred charge of the logged-in student.
  allFinancialHistory: (signal) => api.get('/extra-hours-requests/mine/financial-history', { signal }).then((response) => response.data),
  financialHistory: (id) => api.get(`/extra-hours-requests/${encodeURIComponent(id)}/financial-history`).then((response) => response.data),
  settlementDocument: (id, recordId, download = false) => api
    .get(`/extra-hours-requests/${encodeURIComponent(id)}/financial-records/${encodeURIComponent(recordId)}/document`, {
      params: download ? { download: 'true' } : undefined,
    })
    .then((response) => response.data),
};
