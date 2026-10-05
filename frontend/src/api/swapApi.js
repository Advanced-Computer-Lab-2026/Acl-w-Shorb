import api from './axios';

// Eligible responses must omit requester name, email, student ID, and user ID.
export const listEligibleSwapRequests = () => api.get('/swap-requests/eligible').then((res) => res.data);
export const listMySwapRequests = () => api.get('/swap-requests/mine').then((res) => res.data);
export const completeSwapRequest = (id) => api.post(`/swap-requests/${id}/complete`).then((res) => res.data);
export const withdrawSwapRequest = (id) => api.patch(`/swap-requests/${id}/withdraw`).then((res) => res.data);
