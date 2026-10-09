import api from './axios';

export const swapApi = {
  async getScheduleData(config = {}) {
    const response = await api.get('/swaps/swap-destinations', config);
    return response.data;
  }
};