// Reqs 22, 23, 25, 26, 27: Administrator manages course offerings and their lecture / tutorial / lab slots.
import api from './axios';

const base = '/course-offerings';

export const courseOfferingApi = {
  async previewDuplicate(sourceTerm, targetTerm) {
    const { data } = await api.post(`${base}/duplicate/preview`, { sourceTerm, targetTerm });
    return data;
  },
  async duplicate(sourceTerm, targetTerm) {
    const { data } = await api.post(`${base}/duplicate`, { sourceTerm, targetTerm });
    return data;
  },
  async listTerms() {
    const { data } = await api.get(`${base}/terms`);
    return data.terms;
  },

  /** Active doctors and TAs that can teach slots: [{ _id, fullName, email, kind: 'doctor' | 'ta', department }]. */
  async listInstructors() {
    const { data } = await api.get(`${base}/instructors`);
    return data.instructors;
  },

  /** params: { term, status?, search?, major?, semester? } -> { term, offerings } */
  async list(params) {
    const { data } = await api.get(base, { params });
    return data;
  },

  async get(id) {
    const { data } = await api.get(`${base}/${id}`);
    return data.offering;
  },

  /** body: { term, course, instructors: [{ instructorId }], eligibleGroups } -> { message, offering } */
  async create(body) {
    const { data } = await api.post(base, body);
    return data;
  },

  /** body: { instructors?, eligibleGroups? } */
  async update(id, body) {
    const { data } = await api.patch(`${base}/${id}`, body);
    return data;
  },

  async remove(id) {
    const { data } = await api.delete(`${base}/${id}`);
    return data;
  },

  async setPublished(id, publish) {
    const { data } = await api.post(`${base}/${id}/${publish ? 'publish' : 'unpublish'}`);
    return data;
  },

  /** Publishes / unpublishes the given offerings of a term, or every draft / published one when ids are omitted. */
  async setPublishedForTerm(term, publish, offeringIds) {
    const { data } = await api.post(`${base}/${publish ? 'publish' : 'unpublish'}`, { term, offeringIds });
    return data;
  },

  /** body: { type, groupNumber?, label?, meetings: [{ day, startTime, endTime, room }], instructor: { instructorId }, capacity } */
  async addSlot(offeringId, body) {
    const { data } = await api.post(`${base}/${offeringId}/sections`, body);
    return data;
  },

  async updateSlot(offeringId, slotId, body) {
    const { data } = await api.patch(`${base}/${offeringId}/sections/${slotId}`, body);
    return data;
  },

  async deleteSlot(offeringId, slotId) {
    const { data } = await api.delete(`${base}/${offeringId}/sections/${slotId}`);
    return data;
  },

  /** Catalogue courses to offer (GET /api/courses), e.g. { season: 'winter' }. */
  async listCatalogue(params) {
    const { data } = await api.get('/courses', { params });
    return data.courses;
  },
};
