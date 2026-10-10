import mongoose from 'mongoose';
import { parse } from 'csv-parse/sync';
import Course from '../models/Course.js';
import { normalizeCourseCode } from '../models/_shared.js';
import { readHours, readPlacements } from './courseValidation.js';
import httpError from '../utils/httpError.js';

export const MAX_CSV_BYTES = 1024 * 1024;
export const MAX_COURSE_ROWS = 1000;
export const REQUIRED_HEADERS = [
  'code', 'name', 'lecture_hours', 'tut_hours', 'lab_hours', 'type',
  'faculty', 'placements', 'offering_seasons', 'prerequisites',
];
const canonicalCode = (code) => normalizeCourseCode(code).toUpperCase();
const list = (cell) => cell ? cell.split(';').map((value) => value.trim()) : [];
const invalidImport = (errors) => httpError(400, 'No courses were imported. Correct the CSV errors and upload it again.', errors);

export function parseCourseCsv(csv) {
  if (typeof csv !== 'string' || !csv.trim()) {
    throw invalidImport([{ row: 1, column: 'file', message: 'Upload a nonempty UTF-8 CSV file.' }]);
  }
  if (Buffer.byteLength(csv, 'utf8') > MAX_CSV_BYTES) throw httpError(413, 'CSV files must be 1 MB or smaller.');
  let records;
  try {
    records = parse(csv, { bom: true, trim: true, skip_empty_lines: true, relax_column_count: true });
  } catch (error) {
    throw invalidImport([{ row: (error.records || 0) + 1, column: 'file', message: `Malformed CSV: ${error.message}` }]);
  }
  if (!records.length) throw invalidImport([{ row: 1, column: 'file', message: 'The CSV is empty.' }]);
  const headers = records.shift().map((header) => header.trim().toLowerCase());
  const errors = [];
  for (const header of REQUIRED_HEADERS) {
    if (!headers.includes(header)) errors.push({ row: 1, column: header, message: 'Required column is missing.' });
  }
  headers.forEach((header, index) => {
    if (headers.indexOf(header) !== index) errors.push({ row: 1, column: header, message: 'Duplicate column.' });
    if (!REQUIRED_HEADERS.includes(header)) {
      errors.push({ row: 1, column: header || '(empty)', message: 'Unknown column.' });
    }
  });
  if (!records.length) errors.push({ row: 2, column: 'file', message: 'Include at least one course row.' });
  if (records.length > MAX_COURSE_ROWS) errors.push({ row: 2, column: 'file', message: `Import at most ${MAX_COURSE_ROWS} courses at a time.` });
  if (errors.length) throw invalidImport(errors);

  const seen = new Map();
  const rows = records.map((record, index) => {
    // CSV record numbers: header is row 1; a quoted multiline cell remains one row.
    const row = index + 2;
    const report = (column, message) => errors.push({ row, column, message });
    if (record.length !== headers.length) {
      report('file', `Expected ${headers.length} cells, received ${record.length}.`);
      return null;
    }
    const cells = Object.fromEntries(headers.map((header, i) => [header, record[i].trim()]));
    for (const header of REQUIRED_HEADERS.filter((h) => h !== 'prerequisites')) {
      if (!cells[header]) report(header, 'A value is required.');
    }
    const code = canonicalCode(cells.code);
    if (seen.has(code)) report('code', `Duplicate course code ${code}; already listed on row ${seen.get(code)}.`);
    else seen.set(code, row);

    const rawHours = {};
    for (const [component, column] of [['lecture', 'lecture_hours'], ['tutorial', 'tut_hours'], ['lab', 'lab_hours']]) {
      if (!/^\d+$/.test(cells[column])) report(column, 'Use a whole number of 0 or more.');
      rawHours[component] = Number(cells[column]);
    }
    let contactHours = rawHours;
    try { contactHours = readHours(rawHours); } catch (error) { report('lecture_hours/tut_hours/lab_hours', error.message); }
    const creditHours = contactHours.lecture + contactHours.tutorial + contactHours.lab;
    if (creditHours === 0) report('lecture_hours/tut_hours/lab_hours', 'A course needs at least one lecture, tutorial or lab hour.');

    const placements = list(cells.placements).map((value) => {
      const parts = value.split(':').map((part) => part.trim());
      if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !parts[1]) {
        report('placements', `Invalid placement "${value}". Use semester:MAJOR, for example 5:DMET.`);
      }
      return { semester: Number(parts[0]), major: (parts[1] || '').toUpperCase() };
    });
    try { readPlacements(placements); } catch (error) { report('placements', error.message); }
    const prerequisiteCodes = list(cells.prerequisites).map(canonicalCode);
    if (prerequisiteCodes.some((code) => !code)) report('prerequisites', 'Remove empty entries between semicolons.');

    const fields = {
      code, name: cells.name, courseType: cells.type.toLowerCase(),
      faculty: cells.faculty.toUpperCase(),
      contactHours, creditHours, placements,
      offeringSeasons: list(cells.offering_seasons).map((season) => season.toLowerCase()),
    };
    // Fields outside this CSV contract (description, bachelor-project flag) retain their
    // stored values on updates and schema defaults on creates. Discipline comes from the code.
    return { row, fields, prerequisiteCodes: [...new Set(prerequisiteCodes)] };
  });
  if (errors.length) throw invalidImport(errors);
  return rows;
}

function csvColumn(path) {
  if (path.startsWith('placements')) return 'placements';
  if (path.startsWith('prerequisites')) return 'prerequisites';
  if (path.startsWith('offeringSeasons')) return 'offering_seasons';
  if (path.startsWith('contactHours.')) return { lecture: 'lecture_hours', tutorial: 'tut_hours', lab: 'lab_hours' }[path.split('.')[1]];
  return {
    courseType: 'type',
    creditHours: 'lecture_hours/tut_hours/lab_hours', contactHours: 'lecture_hours/tut_hours/lab_hours',
  }[path] || path;
}

// No writes: build the final catalogue graph, resolve same-file references, and
// run the actual Course document validation (including its pre-validate hooks).
export async function prepareCourseImport(rows, existingCourses, userId) {
  const errors = [];
  const byCode = new Map(existingCourses.map((course) => [canonicalCode(course.code), course]));
  const documents = rows.map(({ row, fields }) => {
    const existing = byCode.get(fields.code);
    if (existing?.isArchived) errors.push({ row, column: 'code', message: `${fields.code} is archived. Restore it before importing updates.` });
    const document = existing || new Course({ createdBy: userId });
    document.set({ ...fields, updatedBy: userId });
    byCode.set(fields.code, document);
    return { row, document, isNew: !existing };
  });

  for (let i = 0; i < rows.length; i += 1) {
    const { prerequisiteCodes } = rows[i];
    const { row, document } = documents[i];
    const ids = [];
    for (const code of prerequisiteCodes) {
      const prerequisite = byCode.get(code);
      if (!prerequisite || prerequisite.isArchived) {
        errors.push({ row, column: 'prerequisites', message: `Prerequisite ${code} ${prerequisite ? 'is archived' : 'was not found in the catalogue or this CSV'}.` });
      } else ids.push(prerequisite._id);
    }
    document.prerequisites = ids;
    try { await document.validate(); } catch (error) {
      if (error.name !== 'ValidationError') throw error;
      for (const [path, issue] of Object.entries(error.errors)) {
        errors.push({ row, column: csvColumn(path), message: issue.message });
      }
    }
  }

  const graph = new Map([...byCode.values()].map((course) => [String(course._id), course.prerequisites.map(String)]));
  for (const { row, document } of documents) {
    const target = String(document._id);
    const pending = [...(graph.get(target) || [])];
    const visited = new Set();
    while (pending.length) {
      const id = pending.pop();
      if (id === target) {
        errors.push({ row, column: 'prerequisites', message: `${document.code} has a prerequisite cycle in the resulting catalogue.` });
        break;
      }
      if (!visited.has(id)) {
        visited.add(id);
        pending.push(...(graph.get(id) || []));
      }
    }
  }
  if (errors.length) throw invalidImport(errors);
  return documents;
}

export async function importCoursesCsv(csv, userId) {
  const rows = parseCourseCsv(csv);
  try {
    return await mongoose.connection.transaction(async (session) => {
      const existing = await Course.find().session(session);
      const documents = await prepareCourseImport(rows, existing, userId);
      // Serial saves use the same transaction. Nothing is committed unless every
      // save succeeds; no fallback to nontransactional writes is permitted.
      for (const { document } of documents) await document.save({ session });
      const created = documents.filter((item) => item.isNew).length;
      return { created, updated: documents.length - created };
    });
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'The catalogue changed during import. No courses were imported; upload the file again.');
    if (error.code === 20 || /Transaction numbers are only allowed|does not support.*transaction/i.test(error.message)) {
      throw httpError(503, 'CSV import requires a MongoDB replica set or sharded cluster. No courses were imported.');
    }
    throw error;
  }
}
