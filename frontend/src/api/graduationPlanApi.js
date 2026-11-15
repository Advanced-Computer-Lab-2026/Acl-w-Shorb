// Graduation plans (Reqs 103-107): advisors only.
import api from './axios';

export const graduationPlanApi = {
  async planning(studentId) { return (await api.get(`/graduation-plans/students/${studentId}/planning`)).data; }, // Req 103
  async list(params = {}) { return (await api.get('/graduation-plans', { params })).data; },                     // Req 106
  async get(id) { return (await api.get(`/graduation-plans/${id}`)).data; },                                      // Req 106
  async create(body) { return (await api.post('/graduation-plans', body)).data; },                                // Reqs 103, 106
  async update(id, body) { return (await api.put(`/graduation-plans/${id}`, body)).data; },                       // Req 104
  async remove(id) { await api.delete(`/graduation-plans/${id}`); },                                              // Req 105
  async submit(id) { return (await api.post(`/graduation-plans/${id}/submit`)).data; },                           // Req 107
};
