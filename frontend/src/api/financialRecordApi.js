import api from './axios';

export const getFinancialRecords = (config) => api.get('/financial-records', config).then((response) => response.data);
