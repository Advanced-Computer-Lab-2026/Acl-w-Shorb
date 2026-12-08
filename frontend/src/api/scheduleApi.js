import api from './axios';

export const scheduleApi = {
  async getUpcomingSlots() {
    const response = await api.get('/schedule/upcoming/me');
    return response.data;
  },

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

  /** Req 75: the lecture / tutorial / lab slots of one course in an advising draft (seats + clashes). */
  async getItemSlots(scheduleId, itemId, config = {}) {
    const response = await api.get(`/schedule/${scheduleId}/items/${itemId}/slots`, config);
    return response.data;
  },

  /** Req 76 / 77: assign a slot, or change the assigned one. Returns the refreshed slots. */
  async assignItemSlot(scheduleId, itemId, type, sectionId) {
    const response = await api.put(`/schedule/${scheduleId}/items/${itemId}/slots/${type}`, { sectionId });
    return response.data;
  },

  /** Req 78: remove an assigned slot. Returns the refreshed slots. */
  async removeItemSlot(scheduleId, itemId, type) {
    const response = await api.delete(`/schedule/${scheduleId}/items/${itemId}/slots/${type}`);
    return response.data;
  },

  async previewAutoSchedule(studentId, payload = {}, config = {}) {
    const response = await api.post(`/schedule/${studentId}/auto-schedule/preview`, payload, config);
    return response.data;
  },

  async applyAutoSchedule(studentId, payload = {}) {
    const response = await api.post(`/schedule/${studentId}/auto-schedule/apply`, payload);
    return response.data;
  },

  async getStudentCourseSchedule(studentId, courseId) {
    const response = await api.get(`/schedule/${studentId}/course/${courseId}`);
    return response.data;
  },
};
