import api from './axios';

export const scheduleApi = {
  /**
   * Fetch the aggregated schedule for a student.
   * @param {string} [studentId] - Optional ID to fetch a specific student's schedule.
   */
  async getMySchedule(studentId = '') {
    const url = studentId ? `/schedule/${studentId}` : '/schedule';
    const response = await api.get(url);
    return response.data;
  },
};
