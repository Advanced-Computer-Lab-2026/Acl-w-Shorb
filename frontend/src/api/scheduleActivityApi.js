import api from './axios';

export const scheduleActivityApi = {
  async getAll() {
    const response = await api.get('/schedule-activity');
    return response.data;
  },

  async getForStudent(studentId) {
    const response = await api.get(`/schedule-activity/${studentId}`);
    return response.data;
  },
};
