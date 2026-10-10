import axios from './axios';

/**
 * Advisor Management API
 */
export const advisorApi = {
  /**
   * Lookup an advisor by email to see their name before adding.
   * GET /api/advisors/lookup?email=...
   */
  lookupAdvisor: async (email) => {
    const response = await axios.get(`/advisors/lookup`, { params: { email } });
    return response.data;
  },

  /**
   * Add an advisor to the advising system.
   * POST /api/advisors
   */
  addAdvisor: async (email) => {
    const response = await axios.post('/advisors', { email });
    return response.data;
  },

  /**
   * Remove an advisor from the advising system.
   * DELETE /api/advisors/:email
   */
  removeAdvisor: async (email) => {
    const response = await axios.delete(`/advisors/${encodeURIComponent(email)}`);
    return response.data;
  },

  /**
   * Every advisor account; inAdvising marks members of the advising system (Req 11, 12, 14).
   * GET /api/advisors
   */
  getAdvisors: async () => {
    const response = await axios.get('/advisors');
    return response.data;
  },
};
