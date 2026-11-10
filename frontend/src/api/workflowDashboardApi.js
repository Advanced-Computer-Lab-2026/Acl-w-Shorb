import axios from './axios';

export const workflowDashboardApi = {
  get: async (termId = '') => {
    const response = await axios.get('/students/workflow-dashboard', {
      params: termId ? { termId } : undefined,
    });
    return response.data;
  },
};
