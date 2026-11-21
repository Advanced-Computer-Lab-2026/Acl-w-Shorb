import api from './axios';
import { SLOT_CHANGE_STATUS } from '../constants/slotChanges';

export const createSlotChangeRequest = (payload) => api.post('/slot-change-requests', payload).then((res) => res.data);

export const getMySlotChangeRequests = () => api.get('/slot-change-requests/mine').then((res) => res.data);

export const withdrawSlotChangeRequest = (id) => api.patch(`/slot-change-requests/${encodeURIComponent(id)}/withdraw`).then((res) => res.data);

export const listStaffSlotChangeRequests = (params, config = {}) => api.get('/slot-change-requests', { ...config, params }).then((res) => res.data);
export const getStaffSlotChangeRequest = (id, config = {}) => api.get(`/slot-change-requests/${encodeURIComponent(id)}`, config).then((res) => res.data);
export const getSlotChangeCourseOptions = (config = {}) => api.get('/slot-change-requests/course-options', config).then((res) => res.data);

export async function getPendingSlotChangeRequestsForStudent(studentId, config = {}) {
  const params = { student: studentId, status: SLOT_CHANGE_STATUS.PENDING, pageSize: 100 };
  const first = await listStaffSlotChangeRequests({ ...params, page: 1 }, config);
  const requests = [...first.requests];
  for (let page = 2; page <= first.totalPages; page += 1) {
    const result = await listStaffSlotChangeRequests({ ...params, page }, config);
    requests.push(...result.requests);
  }
  return [...new Map(requests.map((request) => [request.id, request])).values()];
}

// Req 47: the current slot next to every alternative of the same course component (seats + clashes).
export const getSlotChangeAlternatives = (id, config = {}) => api.get(`/slot-change-requests/${encodeURIComponent(id)}/alternatives`, config).then((res) => res.data);
// Req 48: approve with the exact replacement slot, or reject. The response note is optional.
export const approveSlotChangeRequest = (id, payload) => api.patch(`/slot-change-requests/${encodeURIComponent(id)}/approve`, payload).then((res) => res.data);
export const rejectSlotChangeRequest = (id, payload) => api.patch(`/slot-change-requests/${encodeURIComponent(id)}/reject`, payload).then((res) => res.data);
