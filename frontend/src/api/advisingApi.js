// Advising profile and draft building (Req 59, 60, 63). termId is optional: the server defaults to the current term.
import api from './axios';

const params = (termId) => (termId ? { termId } : undefined);

export const advisingApi = {
  /** Req 59: advising reasons, allowance, schedule status and bachelor-project eligibility. */
  async getProfile(studentId, termId, config = {}) {
    const { data } = await api.get(`/students/${studentId}/advising-profile`, { ...config, params: params(termId) });
    return data;
  },

  /** Req 61, 63: mandatory courses with whether each can still be added to the draft. */
  async getMandatoryCourses(studentId, termId, config = {}) {
    const { data } = await api.get(`/students/${studentId}/advising-schedule/mandatory-courses`, { ...config, params: params(termId) });
    return data;
  },

  /** Req 63: add mandatory courses to the draft (opens the draft if there is none). All or nothing. */
  async addMandatoryCourses(studentId, courseIds, termId) {
    const { data } = await api.post(`/students/${studentId}/advising-schedule/mandatory-courses`, { courseIds, ...(termId ? { termId } : {}) });
    return data;
  },

  /** Req 71: add a course currently listed as eligible to this open schedule draft. */
  async addEligibleCourse(studentId, scheduleId, courseId) {
    const { data } = await api.post(`/students/${studentId}/advising-schedule/courses`, { scheduleId, courseId });
    return data;
  },

  /** Req 72: remove a non-mandatory course item from this open schedule draft. */
  async removeEligibleCourse(studentId, scheduleId, itemId) {
    const { data } = await api.delete(`/students/${studentId}/advising-schedule/${scheduleId}/courses/${itemId}`);
    return data;
  },

  /** Req 60: season is 'winter' or 'spring'. The draft's own season adds it now; the other registers it for that term. */
  async addBachelorProject(studentId, season, termId) {
    const { data } = await api.post(`/students/${studentId}/advising-schedule/bachelor-project`, { season, ...(termId ? { termId } : {}) });
    return data;
  },

  /** Req 60: cancel the bachelor project registered for a later term. */
  async cancelBachelorRegistration(studentId) {
    const { data } = await api.delete(`/students/${studentId}/advising-schedule/bachelor-project/registration`);
    return data;
  },
};
