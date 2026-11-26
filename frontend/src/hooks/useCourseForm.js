// State, checks and saving for the create / edit course form (Reqs 18, 20).
// id undefined = add a new course; otherwise edit that course.
// The checks mirror the backend's rules so most mistakes show before anything is sent;
// the backend still checks everything (duplicate codes, prerequisite loops, ...).
import { useEffect, useState } from 'react';
import * as catalogueApi from '../api/courseCatalogueApi';
import errorMessage from '../utils/errorMessage';
import { SEASON_LABELS, normalizeCourseCode } from '../constants/courses';

const SEASON_ORDER = Object.keys(SEASON_LABELS); // winter, spring, summer

const EMPTY_FORM = {
  code: '', name: '', courseType: 'core', faculty: 'MET',
  lecture: '0', tutorial: '0', lab: '0',
  placements: [{ major: '', semester: '' }],
  offeringSeasons: [], prerequisites: [], isBachelorProject: false, description: '',
};

// Course from the API -> form values (numbers become strings for the inputs).
function toForm(course) {
  return {
    code: course.code,
    name: course.name,
    courseType: course.courseType,
    faculty: course.faculty,
    lecture: String(course.contactHours.lecture),
    tutorial: String(course.contactHours.tutorial),
    lab: String(course.contactHours.lab),
    placements: course.placements.map((p) => ({ major: p.major, semester: String(p.semester) })),
    offeringSeasons: [...course.offeringSeasons],
    prerequisites: course.prerequisites.map((p) => p.code),
    isBachelorProject: course.isBachelorProject,
    description: course.description || '',
  };
}

// Form values -> request body. Seasons and prerequisites are sorted so that only real changes count as changes.
function toBody(form) {
  return {
    code: normalizeCourseCode(form.code),
    name: form.name.trim(),
    contactHours: { lecture: Number(form.lecture), tutorial: Number(form.tutorial), lab: Number(form.lab) },
    courseType: form.courseType,
    faculty: form.faculty,
    placements: form.placements.map((p) => ({ major: p.major, semester: Number(p.semester) })),
    offeringSeasons: [...form.offeringSeasons].sort((a, b) => SEASON_ORDER.indexOf(a) - SEASON_ORDER.indexOf(b)),
    prerequisites: [...form.prerequisites].sort(),
    isBachelorProject: form.isBachelorProject,
    description: form.description.trim(),
  };
}

const isWholeNumber = (v) => /^\d+$/.test(String(v).trim());

// Returns { field: message } for everything that is wrong. An empty object means the form is valid.
function validate(form) {
  const errors = {};
  const code = normalizeCourseCode(form.code);
  if (!code) errors.code = 'Course code is required';
  else if (!/^[A-Za-z]+ \d+[A-Za-z]?$/.test(code)) errors.code = 'Course code must look like "CSEN 701"';

  const name = form.name.trim();
  if (!name) errors.name = 'Course name is required';
  else if (name.length > 200) errors.name = 'Course name must be 200 characters or fewer';

  const hours = [form.lecture, form.tutorial, form.lab];
  if (!hours.every(isWholeNumber)) errors.hours = 'Hours must be whole numbers of 0 or more';
  else if (hours.every((h) => Number(h) === 0)) errors.hours = 'A course needs at least one lecture, tutorial or lab hour';

  const majors = form.placements.map((p) => p.major);
  if (!form.placements.length) errors.placements = 'Add at least one major with its recommended semester';
  else if (form.placements.some((p) => !p.major || !p.semester)) errors.placements = 'Choose a major and a semester on every row';
  else if (majors.some((m, i) => majors.indexOf(m) !== i)) errors.placements = 'Each major can only be listed once';
  else if (majors.includes('ALL') && majors.length > 1) errors.placements = 'All majors already covers CS and DMET';

  if (!form.offeringSeasons.length) errors.offeringSeasons = 'Choose at least one season';
  if (code && form.prerequisites.some((p) => p.toUpperCase() === code.toUpperCase())) {
    errors.prerequisites = 'A course cannot be its own prerequisite';
  }
  return errors;
}

export default function useCourseForm(id, { onSaved }) {
  const isEdit = Boolean(id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loaded, setLoaded] = useState({ id: null, course: null, initialBody: null, error: '', notFound: false });
  const [courseOptions, setCourseOptions] = useState(null); // [{ code, name }] for the prerequisite picker; null while loading
  const [optionsError, setOptionsError] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(''); // message at the top of the form
  const [saving, setSaving] = useState(false);

  // Edit: load the course and fill in the form.
  useEffect(() => {
    if (!isEdit) return undefined;
    let ignore = false;
    catalogueApi.getCourse(id)
      .then(({ course }) => {
        if (ignore) return;
        const values = toForm(course);
        setForm(values);
        setLoaded({ id, course, initialBody: toBody(values), error: '', notFound: false });
      })
      .catch((err) => {
        if (ignore) return;
        const status = err.response?.status;
        setLoaded({
          id, course: null, initialBody: null,
          error: errorMessage(err, 'Could not load this course.'), notFound: status === 404 || status === 400,
        });
      });
    return () => { ignore = true; };
  }, [id, isEdit]);

  // Active (not deleted) courses that can be picked as prerequisites.
  useEffect(() => {
    let ignore = false;
    catalogueApi.listCourses()
      .then(({ courses }) => { if (!ignore) setCourseOptions(courses.map((c) => ({ code: c.code, name: c.name }))); })
      .catch((err) => {
        if (ignore) return;
        setCourseOptions([]);
        setOptionsError(errorMessage(err, 'Could not load the course list for prerequisites.'));
      });
    return () => { ignore = true; };
  }, []);

  // Every change clears that field's error and the message at the top.
  const update = (errorKey, changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setErrors((e) => ({ ...e, [errorKey]: undefined }));
    setError('');
  };

  const setField = (field, value) => update(field, { [field]: value });
  const setHours = (field, value) => update('hours', { [field]: value }); // field: lecture | tutorial | lab

  const addPlacement = () => update('placements', { placements: [...form.placements, { major: '', semester: '' }] });
  const updatePlacement = (index, key, value) => update('placements', {
    placements: form.placements.map((p, i) => (i === index ? { ...p, [key]: value } : p)),
  });
  const removePlacement = (index) => update('placements', { placements: form.placements.filter((_, i) => i !== index) });

  const toggleSeason = (season) => update('offeringSeasons', {
    offeringSeasons: form.offeringSeasons.includes(season)
      ? form.offeringSeasons.filter((s) => s !== season)
      : [...form.offeringSeasons, season],
  });

  const addPrerequisite = (code) => {
    if (!form.prerequisites.includes(code)) update('prerequisites', { prerequisites: [...form.prerequisites, code] });
  };
  const removePrerequisite = (code) => update('prerequisites', { prerequisites: form.prerequisites.filter((p) => p !== code) });

  const validateFields = (fields) => {
    const found = validate(form);
    const stepErrors = Object.fromEntries(fields.map((field) => [field, found[field]]));
    setErrors((current) => ({ ...current, ...stepErrors }));
    setError('');
    return fields.filter((field) => found[field]);
  };

  const submit = async () => {
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setError('Please fix the highlighted fields.');
      return;
    }

    const body = toBody(form);
    let changes = body;
    if (isEdit) {
      // Req 20: send only the fields that changed. Nothing changed -> nothing to send.
      changes = Object.fromEntries(
        Object.entries(body).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(loaded.initialBody[key])),
      );
      if (!Object.keys(changes).length) {
        onSaved({ id, message: 'No changes were made.' });
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const res = isEdit ? await catalogueApi.updateCourse(id, changes) : await catalogueApi.createCourse(body);
      onSaved({ id: res.course.id, message: res.message }); // the page navigates away, so there is nothing to reset
    } catch (err) {
      setError(errorMessage(err, 'Could not save the course.')); // e.g. "Course CSEN 301 already exists"
      setSaving(false);
    }
  };

  const totalHours = [form.lecture, form.tutorial, form.lab].reduce((sum, h) => sum + (isWholeNumber(h) ? Number(h) : 0), 0);

  return {
    isEdit,
    loading: isEdit && loaded.id !== id,
    notFound: loaded.notFound,
    loadError: loaded.error,
    archived: Boolean(loaded.course?.isArchived),
    originalCode: loaded.course?.code,
    form,
    errors,
    error,
    saving,
    totalHours,
    setField,
    setHours,
    addPlacement,
    updatePlacement,
    removePlacement,
    toggleSeason,
    addPrerequisite,
    removePrerequisite,
    // A course can't be its own prerequisite, so its own code is left out of the picker.
    prerequisiteOptions: courseOptions && courseOptions.filter((c) => c.code !== loaded.course?.code),
    optionsError,
    validateFields,
    submit,
  };
}
