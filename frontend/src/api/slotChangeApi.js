import api from './axios';

export const createSlotChangeRequest = (payload) => api.post('/slot-change-requests', payload).then((res) => res.data);

export const getMySlotChangeRequests = () => api.get('/slot-change-requests/mine').then((res) => res.data);

export const withdrawSlotChangeRequest = (id) => api.patch(`/slot-change-requests/${encodeURIComponent(id)}/withdraw`).then((res) => res.data);
