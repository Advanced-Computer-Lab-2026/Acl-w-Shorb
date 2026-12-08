// Sprint 3 bachelor topic selection (Bachleor.md): B1 cycles and B2 topic catalogue.
// Coordinator and Administrator; the backend enforces who may do what (the Admin reads cycles, manages topics).
import api from './axios';

export const bachelorApi = {
  /** { nextTerm, doctors, tas, courses, majors, types, locations, limits } for the cycle and topic forms. */
  async options() {
    const { data } = await api.get('/bachelor/options');
    return data;
  },

  async listCycles() {
    const { data } = await api.get('/bachelor/cycles');
    return data.cycles;
  },

  async getCycle(id) {
    const { data } = await api.get(`/bachelor/cycles/${id}`);
    return data.cycle;
  },

  /** body: { opensAt, proposalDeadline, rankingDeadline, releaseAt (ISO), rankCount, maxStudentsPerSupervisor } */
  async createCycle(body) {
    const { data } = await api.post('/bachelor/cycles', body);
    return data;
  },

  /** Send only the fields that change. */
  async updateCycle(id, body) {
    const { data } = await api.patch(`/bachelor/cycles/${id}`, body);
    return data;
  },

  async publishCycle(id) {
    const { data } = await api.post(`/bachelor/cycles/${id}/publish`);
    return data;
  },

  async deleteCycle(id) {
    const { data } = await api.delete(`/bachelor/cycles/${id}`);
    return data;
  },

  /** { cycle, topics, total } */
  async listTopics(cycleId) {
    const { data } = await api.get(`/bachelor/cycles/${cycleId}/topics`);
    return data;
  },

  async getTopic(id) {
    const { data } = await api.get(`/bachelor/topics/${id}`);
    return data.topic;
  },

  /** body: { title, description, majors, supervisorId, coSupervisorId, capacity, type, location, partner, skills, recommendedCourseIds, status } */
  async createTopic(cycleId, body) {
    const { data } = await api.post(`/bachelor/cycles/${cycleId}/topics`, body);
    return data;
  },

  /** Send only the fields that change (status: 'open' publishes, 'draft' unpublishes). */
  async updateTopic(id, body) {
    const { data } = await api.patch(`/bachelor/topics/${id}`, body);
    return data;
  },

  async withdrawTopic(id, note) {
    const { data } = await api.post(`/bachelor/topics/${id}/withdraw`, { note });
    return data;
  },

  async restoreTopic(id) {
    const { data } = await api.post(`/bachelor/topics/${id}/restore`);
    return data;
  },

  async deleteTopic(id) {
    const { data } = await api.delete(`/bachelor/topics/${id}`);
    return data;
  },

  /** B4: the cycle's topics as .xlsx with the list's filters (staff). Returns the axios response (blob). */
  exportTopics(cycleId, params = {}) {
    return api.get(`/bachelor/cycles/${cycleId}/topics/export`, { params, responseType: 'blob' });
  },

  /** B3: the .xlsx template (Topics, Instructions, Supervisors, Courses sheets). Returns the axios response (blob). */
  importTemplate() {
    return api.get('/bachelor/topics/import-template', { responseType: 'blob' });
  },

  /** B3: import topics from an .xlsx File. status: 'draft' | 'open'. { message, created, status } */
  async importTopics(cycleId, file, status) {
    const { data } = await api.post(`/bachelor/cycles/${cycleId}/topics/import`, file, {
      params: { status },
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    });
    return data;
  },

  /* ---- Student (B1, B4) ---- */

  /** { cycle, eligibility: { eligible, reason }, topicsVisible, topicCount } (cycle null when none is published) */
  async studentCycle() {
    const { data } = await api.get('/bachelor/student/cycle');
    return data;
  },

  /** params: { search, type, location, supervisor, sort }. Returns { cycle, topics, total, supervisorOptions }. */
  async studentTopics(params = {}) {
    const { data } = await api.get('/bachelor/student/topics', { params });
    return data;
  },

  /** { cycle, topic } */
  async studentTopic(id) {
    const { data } = await api.get(`/bachelor/student/topics/${id}`);
    return data;
  },

  /** What the student sees, with the same filters, as .xlsx. Returns the axios response (blob). */
  exportStudentTopics(params = {}) {
    return api.get('/bachelor/student/topics/export', { params, responseType: 'blob' });
  },
  /* ---- B5 proposals ---- */

  /** Student: { doctors, tas, types, locations, limits } for the proposal form. */
  async proposalOptions() {
    const { data } = await api.get('/bachelor/student/proposal-options');
    return data;
  },

  /** Student: { cycle, proposals (newest first), canSubmit, cannotSubmit, canEdit } */
  async myProposals() {
    const { data } = await api.get('/bachelor/student/proposals');
    return data;
  },

  /** Student. body: { title, description, supervisorId, coSupervisorId, type, location, partner, skills, motivation } */
  async submitProposal(body) {
    const { data } = await api.post('/bachelor/student/proposals', body);
    return data;
  },

  /** Student: send only the fields that change. */
  async editProposal(id, body) {
    const { data } = await api.patch(`/bachelor/student/proposals/${id}`, body);
    return data;
  },

  async withdrawProposal(id) {
    const { data } = await api.post(`/bachelor/student/proposals/${id}/withdraw`);
    return data;
  },

  /** Coordinator: { proposals, counts, termName }. params: { status, major, search } */
  async listProposals(cycleId, params = {}) {
    const { data } = await api.get(`/bachelor/cycles/${cycleId}/proposals`, { params });
    return data;
  },

  async getProposal(id) {
    const { data } = await api.get(`/bachelor/proposals/${id}`);
    return data.proposal;
  },

  /** Coordinator. body: { decision: 'accepted' | 'rejected', note, title?, description? } */
  async decideProposal(id, body) {
    const { data } = await api.patch(`/bachelor/proposals/${id}/decision`, body);
    return data;
  },

  async revokeProposal(id, note) {
    const { data } = await api.post(`/bachelor/proposals/${id}/revoke`, { note });
    return data;
  },

  /* ---- B6 ranking ---- */

  /** Student: { cycle, required, ranked, complete, savedAt, editable, readOnlyReason, acceptedProposal, available } */
  async myRanking() {
    const { data } = await api.get('/bachelor/student/ranking');
    return data;
  },

  /** Student: the whole ordered list (first choice first). */
  async saveRanking(topicIds) {
    const { data } = await api.put('/bachelor/student/ranking', { topicIds });
    return data;
  },
  /* ---- B7 assignment and release ---- */

  /** Coordinator: { stats, rows, topics, supervisors, pendingProposals, releaseProblem, stage, termName, releaseAt } */
  async preview(cycleId) {
    const { data } = await api.get(`/bachelor/cycles/${cycleId}/preview`);
    return data;
  },

  /** Coordinator: "Release now" (after the ranking deadline). { message, stats } */
  async release(cycleId) {
    const { data } = await api.post(`/bachelor/cycles/${cycleId}/release`);
    return data;
  },

  /** Coordinator: { termName, releasedAt, stats, rows, supervisorOptions, topicOptions }. params: { search, major, match, supervisor, flag } */
  async results(cycleId, params = {}) {
    const { data } = await api.get(`/bachelor/cycles/${cycleId}/results`, { params });
    return data;
  },

  exportResults(cycleId) {
    return api.get(`/bachelor/cycles/${cycleId}/results/export`, { responseType: 'blob' });
  },

  /** Coordinator: assign / move (topicId) or unassign (null). { message, results } */
  async changeAssignment(cycleId, studentId, topicId, reason) {
    const { data } = await api.put(`/bachelor/cycles/${cycleId}/assignments/${studentId}`, { topicId, reason });
    return data;
  },

  /** Student: { cycle, eligibility, released, delayed, assignment } */
  async myAssignment() {
    const { data } = await api.get('/bachelor/student/assignment');
    return data;
  },

  /** Advisor (advising students) / Coordinator: { cycle, eligibility, ranking, rankCount, proposal, assignment } */
  async studentOverview(studentId) {
    const { data } = await api.get(`/bachelor/students/${studentId}`);
    return data;
  },
};
