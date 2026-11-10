import api from './axios';

export const getFinancialRecords = (params = {}, config = {}) => api.get('/financial-records', { ...config, params }).then((response) => response.data);
