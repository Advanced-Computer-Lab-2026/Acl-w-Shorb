import axios from './axios';

/**
 * User Management API
 */
export const userApi = {
  /**
   * Get the profile of the authenticated user.
   * GET /api/users/me
   */
  getMyProfile: async () => {
    const response = await axios.get('/users/me');
    return response.data;
  },

  /**
   * Update a user's account status (active/inactive).
   * PATCH /api/users/:id/status
   * Req 13: Administrator only.
   */
  updateAccountStatus: async (userId, status) => {
    const response = await axios.patch(`/users/${userId}/status`, { status });
    return response.data;
  },
};
