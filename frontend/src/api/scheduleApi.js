import api from './axios';

export const scheduleApi = {
  /**
   * Fetch the aggregated schedule for a student.
   * @param {string} [studentId] - Optional ID to fetch a specific student's schedule.
   */
  async getMySchedule(studentId = '', config = {}) {
    const url = studentId ? `/schedule/${studentId}` : '/schedule';
    const response = await api.get(url, config);
    return response.data;
  },

  /**
   * Fetch all schedule versions/drafts on record for an advising student.
   * @param {string} studentId - The student's ID.
   */
  async getStudentScheduleVersions(studentId, config = {}) {
    const response = await api.get(`/schedule/${studentId}/versions`, config);
    return response.data;
  },

  /** Return a processed advising schedule to Draft. Req 82. */
  async reopenSchedule(scheduleId, reason) {
    const response = await api.patch(`/schedule/${scheduleId}/reopen`, { reason });
    return response.data;
  },

  async getStudentCourseSchedule(studentId, courseId) {
    const response = await api.get(`/schedule/${studentId}/course/${courseId}`);
    return response.data;
  }
};
