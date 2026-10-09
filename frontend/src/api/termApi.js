import api from './axios';

/**
 * Academic terms API (Req 16, 17).
 */
export const termApi = {
  /**
   * The current academic term, with its advising and swap deadlines.
   * GET /api/terms/current
   */
  async getCurrentTerm() {
    const response = await api.get('/terms/current');
    return response.data;
  },
};
