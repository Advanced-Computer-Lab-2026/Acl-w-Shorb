import axios from './axios';

/**
 * Student Management API additions for Advisor Assignment
 */
export const studentApi = {
  // ... existing methods (if any)

  /**
   * Assign or reassign an advisor to a student.
   * PUT /api/students/:id/advisor
   * Req 17: Coordinator only.
   */
  assignAdvisor: async (studentId, advisorEmail) => {
    const response = await axios.put(`/students/${studentId}/advisor`, { advisorEmail });
    return response.data;
  },
};
