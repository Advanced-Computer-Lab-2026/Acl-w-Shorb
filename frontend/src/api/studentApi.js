import axios from './axios';

/**
 * Advisor assignment (Coordinator) and the advising student's own advisor.
 */
export const studentApi = {
  /**
   * Assign or reassign an advisor to an advising student.
   * PUT /api/students/:id/advisor — Req 14, Coordinator only.
   */
  assignAdvisor: async (studentId, advisorEmail) => {
    const response = await axios.put(`/students/${studentId}/advisor`, { advisorEmail });
    return response.data;
  },

  /**
   * The logged-in advising student's assigned advisor ({ advisor: { fullName, email } | null }).
   * GET /api/students/me/advisor — Req 15.
   */
  getMyAdvisor: async () => {
    const response = await axios.get('/students/me/advisor');
    return response.data;
  },
};
