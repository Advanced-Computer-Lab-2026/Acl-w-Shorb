// Reqs 16, 17: form values <-> API body for an academic term, and the same date rules the backend checks
// (termRules.js, a copy of backend/src/utils/termRules.js), so mistakes show next to the field before saving.
import {
  ACADEMIC_YEAR_PATTERN, TERM_DAY_FIELDS, TERM_DEADLINE_FIELDS, toDayInput, toDeadlineInput,
} from '../../constants/terms.js';
import { termDateProblems } from './termRules.js';

const ALL_DATE_FIELDS = [...TERM_DAY_FIELDS, ...TERM_DEADLINE_FIELDS];

/** Form values for a term (empty for a new one). */
export function toFormValues(term) {
  return {
    academicYear: term?.academicYear ?? '',
    season: term?.season ?? '',
    termStart: toDayInput(term?.termStart),
    termEnd: toDayInput(term?.termEnd),
    teachingStart: toDayInput(term?.teachingStart),
    teachingEnd: toDayInput(term?.teachingEnd),
    advisingDeadline: toDeadlineInput(term?.advisingDeadline),
    swapDeadline: toDeadlineInput(term?.swapDeadline),
    installmentLabel: term?.installment?.label ?? '',
    installmentDueDate: toDayInput(term?.installment?.dueDate),
    isCurrent: false,
  };
}

// "2026-09-19" is read as midnight UTC, exactly like the backend; "2026-10-20T23:59" is local time.
const asDate = (value) => (value ? new Date(value) : null);

/** { field: message } for everything wrong with the form; empty when it can be saved. */
export function validateTerm(values) {
  const errors = {};
  const year = values.academicYear.trim();
  if (!year) errors.academicYear = 'Enter the academic year';
  else if (!ACADEMIC_YEAR_PATTERN.test(year)) errors.academicYear = 'Academic year must look like 2026/2027';
  else {
    const [first, second] = year.split('/').map(Number);
    if (second !== first + 1) errors.academicYear = 'Academic year must be two consecutive years, e.g. 2026/2027';
  }
  if (!values.season) errors.season = 'Choose a season';

  const d = {};
  ALL_DATE_FIELDS.forEach(({ name, label }) => {
    d[name] = asDate(values[name]);
    if (!d[name] || Number.isNaN(d[name].getTime())) errors[name] = `Enter the ${label.toLowerCase()}`;
  });

  // Season windows, date order, deadline windows and installment: same rules and messages as the backend.
  const FIELD = { 'installment.label': 'installmentLabel', 'installment.dueDate': 'installmentDueDate' };
  termDateProblems({
    academicYear: errors.academicYear ? null : year,
    season: values.season,
    ...d,
    installment: values.installmentDueDate
      ? { label: values.installmentLabel.trim(), dueDate: asDate(values.installmentDueDate) }
      : undefined,
  }).forEach(({ field, message }) => {
    const name = FIELD[field] || field;
    if (!errors[name]) errors[name] = message;
  });
  return errors;
}

/** The API body. When editing, only the fields that changed are sent (PATCH). */
export function toTermBody(values, initial = null) {
  const full = {
    academicYear: values.academicYear.trim(),
    season: values.season,
    termStart: values.termStart,
    termEnd: values.termEnd,
    teachingStart: values.teachingStart,
    teachingEnd: values.teachingEnd,
    advisingDeadline: new Date(values.advisingDeadline).toISOString(),
    swapDeadline: new Date(values.swapDeadline).toISOString(),
  };
  const installmentChanged = !initial
    || values.installmentLabel !== initial.installmentLabel
    || values.installmentDueDate !== initial.installmentDueDate;
  if (installmentChanged && (values.installmentLabel.trim() || values.installmentDueDate)) {
    full.installment = { label: values.installmentLabel.trim(), dueDate: values.installmentDueDate || undefined };
  }
  if (values.isCurrent) full.isCurrent = true;
  if (!initial) return full;

  const before = toTermBody({ ...initial, isCurrent: false });
  return Object.fromEntries(Object.entries(full).filter(([key, value]) => (
    key === 'installment' || key === 'isCurrent' || value !== before[key]
  )));
}
