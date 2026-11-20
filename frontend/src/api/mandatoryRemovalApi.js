// Mandatory-course removal requests: Req 64 (Advisor) and Req 65-69 (Coordinator).
import api from './axios';

const base = '/mandatory-course-removal-requests';

export const mandatoryRemovalApi = {
  /** Req 64. body: { studentId, courseId, reason, details, pairedCourseId?, termId? } */
  async create(body) {
    const { data } = await api.post(base, body);
    return data;
  },

  /** Req 65-67. params: { search, advisor, status, from, to, page, pageSize } */
  async list(params, config = {}) {
    const { data } = await api.get(base, { ...config, params });
    return data;
  },

  /** Req 67: Advisors who have submitted requests (removed Advisors included). */
  async advisorOptions(config = {}) {
    const { data } = await api.get(`${base}/advisor-options`, config);
    return data.advisors;
  },

  /** Req 68: the request with its history and, while pending, what approval would change. */
  async get(id, config = {}) {
    const { data } = await api.get(`${base}/${id}`, config);
    return data.request;
  },

  /** Req 69. decision: 'approved' | 'rejected'; note is required. */
  async decide(id, decision, note) {
    const { data } = await api.patch(`${base}/${id}/decision`, { decision, note });
    return data;
  },
};
