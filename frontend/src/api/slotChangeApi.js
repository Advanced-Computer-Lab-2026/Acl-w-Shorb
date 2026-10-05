import api from './axios';

export const createSlotChangeRequest = (payload) => api.post('/slot-change-requests', payload).then((res) => res.data);
