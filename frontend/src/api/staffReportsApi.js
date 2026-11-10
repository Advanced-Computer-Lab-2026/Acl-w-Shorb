import api from './axios';

export const loadActivity = (params, signal) => api.get('/schedule-activity', { params, signal }).then((r) => r.data);
export const loadPendingWork = (params, signal) => api.get('/coordinator/pending-work', { params, signal }).then((r) => r.data);

export async function exportActivity(params) {
  try {
    const { data } = await api.get('/schedule-activity/export', { params, responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url; link.download = 'schedule-activity.csv';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (error.response?.data instanceof Blob) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* keep the original error */ }
    }
    throw error;
  }
}
