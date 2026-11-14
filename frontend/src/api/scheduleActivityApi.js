import api from './axios';

export const scheduleActivityApi = {
  async getAll(params = {}) {
    const response = await api.get('/schedule-activity', { params });
    return response.data;
  },

  async getForStudent(studentId, params = {}) {
    const response = await api.get(`/schedule-activity/${studentId}`, { params });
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
