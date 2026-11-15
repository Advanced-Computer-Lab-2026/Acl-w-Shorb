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

  /** Req 60: season is 'winter' or 'spring'. */
  async addBachelorProject(studentId, season, termId) {
    const { data } = await api.post(`/students/${studentId}/advising-schedule/bachelor-project`, { season, ...(termId ? { termId } : {}) });
    return data;
  },
};
