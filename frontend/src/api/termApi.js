// Reqs 16, 17: academic terms. Anyone logged in can read them; only the Administrator creates or updates them.
import api from './axios';

const base = '/terms';

export const termApi = {
  /** Every term, newest first. */
  async list() {
    const { data } = await api.get(base);
    return data;
  },

  /** The current term, with its advising and swap deadlines. */
  async getCurrent() {
    const { data } = await api.get(`${base}/current`);
    return data;
  },

  /** A term by id, with its advising and swap deadlines. */
  async getById(id) {
    const { data } = await api.get(`${base}/${id}`);
    return data;
  },

  /** body: { academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, swapDeadline, installment?, isCurrent? } */
  async create(body) {
    const { data } = await api.post(base, body);
    return data;
  },

  /** Send only the fields that change. { isCurrent: true } makes the term the current one. */
  async update(id, body) {
    const { data } = await api.patch(`${base}/${id}`, body);
    return data;
  },
};
