import api from './axios';

export const scheduleActivityApi = {
  async getAll(params = {}, signal) {
    const response = await api.get('/schedule-activity', { params, signal });
    return response.data;
  },

  async getForStudent(studentId, params = {}, signal) {
    const response = await api.get(`/schedule-activity/${studentId}`, { params, signal });
    return response.data;
  },

  async exportAll(params = {}) {
    const response = await api.get('/schedule-activity/export', { params, responseType: 'blob' });
    return response;
  },

  async exportForStudent(studentId, params = {}) {
    const response = await api.get(`/schedule-activity/${studentId}/export`, { params, responseType: 'blob' });
    return response;
  },
};
