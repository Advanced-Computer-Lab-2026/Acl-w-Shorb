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
};
