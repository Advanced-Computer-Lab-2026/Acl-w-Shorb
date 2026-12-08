// Reqs 28, 29, 30: standard schedule templates for normal students (one per major, semester and study group).
// A template has one timetable per tutorial of its group, built from the slots tagged with that group.
// Coordinators edit them; Administrators can read them.
import api from './axios';

const base = '/schedule-groups';

export const scheduleGroupApi = {
  /** params: { term?, major?, semester?, status? } -> { term: { id, name }, groups } */
  async list(params) {
    const { data } = await api.get(base, { params });
    return data;
  },

  /** One template with its timetable and `validation: { complete, issues }`. */
  async get(id) {
    const { data } = await api.get(`${base}/${id}`);
    return data;
  },

  /** The "new template" page: { term, major, semester, courses, studyGroups: [{ groupNumber, tutorialNumbers, template }], untaggedSlots }. */
  async builder({ term, major, semester }) {
    const { data } = await api.get(`${base}/builder`, { params: { term, major, semester } });
    return data;
  },

  /** The same lists for editing a template, plus the template itself under `template`. */
  async editBuilder(id) {
    const { data } = await api.get(`${base}/${id}/builder`);
    return data;
  },

  /**
   * What a group's template would be, before saving: { courses (with lectureOptions), tutorials, validation }.
   * body: { term?, major, semester, groupNumber, lectures? } to create, or { templateId, lectures? } to edit.
   */
  async preview(body) {
    const { data } = await api.post(`${base}/preview`, body);
    return data;
  },

  /** Auto-pick lectures for one group or discover missing study groups in a term/cohort. */
  async autoCreatePreview(body, config = {}) {
    const { data } = await api.post(`${base}/auto-create/preview`, body, config);
    return data;
  },

  /** Batch-create auto-generated ScheduleGroup templates (drafts by default, optional autoPublish). */
  async autoCreateApply(body) {
    const { data } = await api.post(`${base}/auto-create/apply`, body);
    return data;
  },

  /** body: { term, major, semester, groupNumber, label?, lectures?: { courseId: lectureId } } */
  async create(body) {
    const { data } = await api.post(base, body);
    return data;
  },

  /** body: { label?, lectures? } (sending lectures rebuilds the tutorials from the tags). Returns the template plus `studentsUpdated`. */
  async update(id, body) {
    const { data } = await api.patch(`${base}/${id}`, body);
    return data;
  },

  async publish(id) {
    const { data } = await api.post(`${base}/${id}/publish`);
    return data;
  },

  /** Students currently in the group. */
  async students(id) {
    const { data } = await api.get(`${base}/${id}/students`);
    return data.students;
  },

  /** Normal students of the same major and semester, each with their current group. -> { students, truncated } */
  async candidates(id, search) {
    const { data } = await api.get(`${base}/${id}/candidates`, { params: search ? { search } : {} });
    return data;
  },

  /** studentIds are GUC IDs ("62-1101"). -> { message, students: [{ studentId, fullName, action, fromGroup }] } */
  async assignStudents(id, studentIds, tutorialNumber) {
    const { data } = await api.post(`${base}/${id}/students`, { studentIds, tutorialNumber });
    return data;
  },
};
