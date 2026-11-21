import api from './axios';

const EXPORT_PAGE_SIZE = 200; // the API's maximum page size

/** One page: { financialRecords, total, page, pageSize }. */
export const getFinancialRecords = (params = {}, config = {}) => api.get('/financial-records', { ...config, params }).then((response) => response.data);

/** Every record matching the filters, page by page (R127 export). */
export async function getAllFinancialRecords(params = {}, config = {}) {
  const records = [];
  for (let page = 1; ; page += 1) {
    const data = await getFinancialRecords({ ...params, page, pageSize: EXPORT_PAGE_SIZE }, config);
    records.push(...data.financialRecords);
    if (data.financialRecords.length === 0 || records.length >= data.total) return records;
  }
}

export const getFinancialRecord = (id, config = {}) => api.get(`/financial-records/${encodeURIComponent(id)}`, config).then((response) => response.data.financialRecord);

export const reverseFinancialRecord = (id, reason) => api
  .post(`/financial-records/${encodeURIComponent(id)}/reversal`, { reason })
  .then((response) => response.data.financialRecord);
