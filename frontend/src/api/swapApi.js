import api from './axios';

export const swapApi = {
  async getScheduleData(config = {}) {
    const response = await api.get('/swaps/swap-destinations', config);
    return response.data;
  },

  // Req 35: desiredGroups = [{ groupId, tutorialNumber }]. Current group/schedule are taken from the server.
  async submitRequest(desiredGroups) {
    const response = await api.post('/swap-requests', { desiredGroups });
    return response.data;
  },

  // Req 36: eligible requests are anonymous (no requester name, email, student ID or user ID).
  async listEligibleRequests() {
    const response = await api.get('/swap-requests/eligible');
    return response.data;
  },

  // { blockedReason }: why my schedule cannot be swapped (I already passed one of my group's courses), or null.
  async getAvailability() {
    const response = await api.get('/swap-requests/availability');
    return response.data;
  },

  // Req 38: my own requests and the ones I completed.
  async listMyRequests(status) {
    const response = await api.get('/swap-requests/mine', { params: { status } });
    return response.data;
  },

  // Req 37
  async completeRequest(id) {
    const response = await api.post(`/swap-requests/${id}/complete`);
    return response.data;
  },

  // Req 39
  async withdrawRequest(id) {
    const response = await api.patch(`/swap-requests/${id}/withdraw`);
    return response.data;
  },
};
