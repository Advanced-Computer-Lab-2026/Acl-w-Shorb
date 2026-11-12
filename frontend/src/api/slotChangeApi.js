import api from './axios';

export const createSlotChangeRequest = (payload) => api.post('/slot-change-requests', payload).then((res) => res.data);

export const getMySlotChangeRequests = () => api.get('/slot-change-requests/mine').then((res) => res.data);

export const withdrawSlotChangeRequest = (id) => api.patch(`/slot-change-requests/${encodeURIComponent(id)}/withdraw`).then((res) => res.data);

export const listStaffSlotChangeRequests = (params, config = {}) => api.get('/slot-change-requests', { ...config, params }).then((res) => res.data);
export const getStaffSlotChangeRequest = (id, config = {}) => api.get(`/slot-change-requests/${encodeURIComponent(id)}`, config).then((res) => res.data);
export const getSlotChangeCourseOptions = (config = {}) => api.get('/slot-change-requests/course-options', config).then((res) => res.data);
