// Exit-exam requests: advisor asks (Req 108), Coordinator decides (Req 109), advising student views (Req 115).
import api from './axios';

export const exitExamApi = {
  async request(body) { return (await api.post('/exit-exam-requests', body)).data; },                    // Req 108
  async listAll(params = {}) { return (await api.get('/exit-exam-requests', { params })).data; },        // Req 109
  async decide(id, body) { return (await api.patch(`/exit-exam-requests/${id}/decision`, body)).data; }, // Req 109
  async listMine() { return (await api.get('/exit-exam-requests/mine')).data; },                         // Req 115
};
