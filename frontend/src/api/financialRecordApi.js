import api from './axios';

export const getFinancialRecords = (params = {}, config = {}) => api.get('/financial-records', { ...config, params }).then((response) => response.data);

export const getFinancialRecord = (id, config = {}) => api.get(`/financial-records/${encodeURIComponent(id)}`, config).then((response) => response.data.financialRecord);
