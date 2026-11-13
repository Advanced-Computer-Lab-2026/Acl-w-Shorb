import api from './axios';

export const scheduleApi = {
  /**
   * Create the advising student's open draft, or return the existing draft to resume.
   */
  async createOrResumeAdvisingDraft(studentId) {
    const response = await api.post(`/schedule/${studentId}/drafts`);
    return response.data;
  },

  async getEligibleAdvisingCourses(studentId, scheduleId, config = {}) {
    const response = await api.get(`/schedule/${studentId}/${scheduleId}/eligible-courses`, config);
    return response.data;
  },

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

  async markReadyForStudentReview(scheduleId) {
    const response = await api.patch(`/schedule/${scheduleId}/ready-for-review`);
    return response.data;
  },

  async processSchedule(scheduleId) {
    const response = await api.patch(`/schedule/${scheduleId}/process`);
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
  },
};
