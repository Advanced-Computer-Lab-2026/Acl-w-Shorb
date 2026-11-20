// Graduation plans: Reqs 103-107 (Advisors), 110-113 (Coordinator review), 114 (advising student).
import api from './axios';

export const graduationPlanApi = {
  async planning(studentId) { return (await api.get(`/graduation-plans/students/${studentId}/planning`)).data; }, // Req 103
  async list(params = {}) { return (await api.get('/graduation-plans', { params })).data; },                     // Req 106
  async get(id) { return (await api.get(`/graduation-plans/${id}`)).data; },                                      // Req 106
  async create(body) { return (await api.post('/graduation-plans', body)).data; },                                // Reqs 103, 106
  async update(id, body) { return (await api.put(`/graduation-plans/${id}`, body)).data; },                       // Req 104
  async remove(id) { await api.delete(`/graduation-plans/${id}`); },                                              // Req 105
  async submit(id) { return (await api.post(`/graduation-plans/${id}/submit`)).data; },                           // Req 107

  // Coordinator (Reqs 110-113). params: { status, advisor, from, to, search, page, pageSize }
  async listForReview(params, config = {}) { return (await api.get('/graduation-plans', { ...config, params })).data; },
  async advisorOptions(config = {}) { return (await api.get('/graduation-plans/advisor-options', config)).data.advisors; },
  async getForReview(id, config = {}) { return (await api.get(`/graduation-plans/${id}`, config)).data.plan; },
  /** decision: 'approved' (accept) | 'rejected'; the note is required. */
  async decide(id, decision, note) { return (await api.patch(`/graduation-plans/${id}/decision`, { decision, note })).data; },

  // Advising student (Req 114): { plan } or { plan: null } when nothing is accepted yet.
  async accepted(config = {}) { return (await api.get('/graduation-plans/accepted', config)).data.plan; },
};
