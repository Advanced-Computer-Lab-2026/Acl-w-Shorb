/**
 * Sprint 3 B3 (Bachleor.md): bachelor topics from an .xlsx sheet.
 *   readSheetRows()   pure: the header row and data rows -> values by column (header names are case-insensitive)
 *   validateRows()    pure: every row through the same rules as a manual topic (bachelorRules.topicFieldProblems),
 *                     supervisors / co-supervisors matched by email, recommended courses by code, duplicate titles
 *                     inside the file and against the cycle. Errors are listed by row and column.
 *   importTopics()    all or nothing, in one transaction (like the course CSV import).
 *   templateWorkbook() the downloadable template: the Topics sheet with an example, plus Instructions,
 *                     Supervisors and Courses sheets to copy from.
 */
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import * as E from '../constants/index.js';
import { BachelorTopic, Course, Instructor } from '../models/index.js';
import { normalizeCourseCode } from '../models/_shared.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { cycleStage, titleKey, topicFieldProblems } from './bachelorRules.js';
import { TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS, loadCycle } from './bachelorCycleService.js';

const L = E.BACHELOR_LIMITS;
export const IMPORT_LIMITS = Object.freeze({ MAX_BYTES: 2 * 1024 * 1024, MAX_ROWS: 300 });

// Column key -> header shown in the template (a trailing * marks a required column).
export const IMPORT_COLUMNS = Object.freeze([
  { key: 'title', header: 'Title*', width: 40 },
  { key: 'description', header: 'Description*', width: 70 },
  { key: 'majors', header: 'Majors*', width: 12 },
  { key: 'supervisorEmail', header: 'Supervisor Email*', width: 30 },
  { key: 'coSupervisorEmail', header: 'Co-supervisor Email', width: 30 },
  { key: 'capacity', header: 'Capacity', width: 10 },
  { key: 'type', header: 'Type*', width: 14 },
  { key: 'location', header: 'Location', width: 14 },
  { key: 'partner', header: 'Partner', width: 24 },
  { key: 'skills', header: 'Skills', width: 30 },
  { key: 'recommendedCourses', header: 'Recommended Courses', width: 28 },
]);
const REQUIRED = IMPORT_COLUMNS.filter((c) => c.header.endsWith('*')).map((c) => c.key);
const headerKey = (text) => String(text ?? '').replace(/\*/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
const COLUMN_BY_HEADER = new Map(IMPORT_COLUMNS.map((c) => [headerKey(c.header), c]));
const label = (key) => IMPORT_COLUMNS.find((c) => c.key === key)?.header.replace('*', '') || key;

/** A cell's text, whatever exceljs gives (plain value, rich text, hyperlink, formula result). */
export function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('').trim();
    if ('text' in value) return cellText(value.text);
    if ('result' in value) return cellText(value.result);
    if (value instanceof Date) return value.toISOString();
    return '';
  }
  return String(value).trim();
}

/**
 * Pure. `sheetRows`: arrays of cell values, the header first (row numbers as in Excel: header = 1).
 * Returns { rows: [{ row, values: { key: text } }], problems: [{ row, column, message }] }. Empty rows are skipped.
 */
export function readSheetRows(sheetRows) {
  const [header = [], ...data] = sheetRows;
  const columns = header.map((cell) => COLUMN_BY_HEADER.get(headerKey(cellText(cell)))?.key || null);
  const missing = REQUIRED.filter((key) => !columns.includes(key));
  if (missing.length) {
    return { rows: [], problems: missing.map((key) => ({ row: 1, column: label(key), message: 'This column is missing from the header row. Start from the template.' })) };
  }
  const rows = [];
  data.forEach((cells, index) => {
    const values = {};
    columns.forEach((key, i) => { if (key) values[key] = cellText(cells[i]); });
    if (Object.values(values).some(Boolean)) rows.push({ row: index + 2, values });
  });
  if (!rows.length) return { rows, problems: [{ row: 2, column: '', message: 'The sheet has no topics under the header row.' }] };
  if (rows.length > IMPORT_LIMITS.MAX_ROWS) return { rows: [], problems: [{ row: 1, column: '', message: `At most ${IMPORT_LIMITS.MAX_ROWS} topics per file (this one has ${rows.length}).` }] };
  return { rows, problems: [] };
}

const TYPE_BY_TEXT = new Map(Object.entries(TOPIC_TYPE_LABELS).flatMap(([value, text]) => [[value, value], [text.toLowerCase(), value]]));
const LOCATION_BY_TEXT = new Map([
  ...Object.entries(TOPIC_LOCATION_LABELS).flatMap(([value, text]) => [[value, value], [text.toLowerCase(), value]]),
  ['cairo', 'guc_cairo'], ['berlin', 'guc_berlin'],
]);
const list = (text) => String(text || '').split(/[,;/\n]/).map((s) => s.trim()).filter(Boolean);

/**
 * Pure. Turns rows into topic values with the manual-topic rules.
 * ctx: { doctors: Map(email -> { _id, isActive }), tas: Map(...), courses: Map(CODE -> _id), takenTitleKeys: Set }
 * Returns { topics: [{ row, values }], errors: [{ row, column, message }] }.
 */
export function validateRows(rows, ctx) {
  const errors = [];
  const topics = [];
  const seen = new Map(); // title key -> first row with it
  rows.forEach(({ row, values: v }) => {
    const add = (key, message) => errors.push({ row, column: label(key), message });
    const type = TYPE_BY_TEXT.get(v.type?.toLowerCase());
    if (!type) add('type', `"${v.type || ''}" is not a type: use Research, Development or Industry.`);
    const location = v.location ? LOCATION_BY_TEXT.get(v.location.toLowerCase()) : E.BACHELOR_TOPIC_LOCATIONS.CAIRO;
    if (!location) add('location', `"${v.location}" is not a location: use GUC Cairo, GUC Berlin or Company.`);
    const majors = [...new Set(list(v.majors).map((m) => m.toUpperCase()))].sort();
    const capacity = v.capacity ? Number(v.capacity) : 1;

    const supervisor = ctx.doctors.get(v.supervisorEmail?.toLowerCase());
    if (!v.supervisorEmail) add('supervisorEmail', 'Required.');
    else if (!supervisor) add('supervisorEmail', `${v.supervisorEmail} is not a doctor in the system.`);
    else if (!supervisor.isActive) add('supervisorEmail', `${v.supervisorEmail} is no longer active.`);
    let coSupervisor = null;
    if (v.coSupervisorEmail) {
      coSupervisor = ctx.tas.get(v.coSupervisorEmail.toLowerCase());
      if (!coSupervisor) add('coSupervisorEmail', `${v.coSupervisorEmail} is not a teaching assistant in the system.`);
      else if (!coSupervisor.isActive) add('coSupervisorEmail', `${v.coSupervisorEmail} is no longer active.`);
    }
    const unknownCourses = [];
    const recommended = list(v.recommendedCourses).map((code) => {
      const id = ctx.courses.get(normalizeCourseCode(code).toUpperCase());
      if (!id) unknownCourses.push(code);
      return id;
    }).filter(Boolean);
    if (unknownCourses.length) add('recommendedCourses', `Not in the catalogue: ${unknownCourses.join(', ')}.`);

    const topic = {
      title: (v.title || '').replace(/\s+/g, ' ').trim(),
      description: (v.description || '').trim(),
      majors,
      supervisor: supervisor?._id ?? (v.supervisorEmail ? 'unknown' : null),
      coSupervisor: coSupervisor?._id ?? null,
      capacity,
      type: type || v.type,
      location: location || v.location,
      partner: (v.partner || '').trim(),
      skills: [...new Set(list(v.skills))],
      recommendedCourses: [...new Set(recommended.map(String))],
    };
    // The manual-topic rules (supervisor existence is reported above, so skip it here).
    const COLUMN_OF = { recommendedCourses: 'recommendedCourses', supervisor: 'supervisorEmail' };
    topicFieldProblems(topic).filter((p) => p.field !== 'supervisor' && !(p.field === 'type' && !type) && !(p.field === 'location' && !location))
      .forEach((p) => add(COLUMN_OF[p.field] || p.field, `${p.message}.`));

    const key = titleKey(topic.title);
    if (key && ctx.takenTitleKeys.has(key)) add('title', 'A topic with this title already exists in this cycle.');
    else if (key && seen.has(key)) add('title', `Same title as row ${seen.get(key)}.`);
    if (key && !seen.has(key)) seen.set(key, row);
    topics.push({ row, values: topic });
  });
  // Read like the sheet: by row, then left to right.
  const order = (column) => IMPORT_COLUMNS.findIndex((c) => label(c.key) === column);
  errors.sort((a, b) => a.row - b.row || order(a.column) - order(b.column));
  return { topics: errors.length ? [] : topics, errors };
}

async function referenceMaps(cycleId) {
  const [instructors, courses, topics] = await Promise.all([
    Instructor.find().select('email kind isActive').lean(),
    Course.find({ isArchived: { $ne: true } }).select('code').lean(),
    BachelorTopic.find({ cycle: cycleId }).select('titleKey').lean(),
  ]);
  return {
    doctors: new Map(instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.DOCTOR).map((i) => [i.email.toLowerCase(), i])),
    tas: new Map(instructors.filter((i) => i.kind === E.INSTRUCTOR_KINDS.TA).map((i) => [i.email.toLowerCase(), i])),
    courses: new Map(courses.map((c) => [c.code.toUpperCase(), c._id])),
    takenTitleKeys: new Set(topics.map((t) => t.titleKey)),
  };
}

/** The first sheet's rows as arrays of cell values (exceljs row.values is 1-based). */
async function sheetRowsOf(buffer) {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw httpError(400, 'This file could not be read as an Excel workbook (.xlsx). Save it as .xlsx and try again.');
  }
  const sheet = book.worksheets[0];
  if (!sheet) throw httpError(400, 'The workbook has no sheets.');
  const rows = [];
  for (let r = 1; r <= sheet.rowCount; r += 1) rows.push((sheet.getRow(r).values || []).slice(1));
  return rows;
}

/**
 * POST /api/bachelor/cycles/:id/topics/import?status=draft|open (Coordinator, Admin). Body: the .xlsx bytes.
 * All or nothing: any problem -> 400 with { details: [{ row, column, message }] } and nothing is saved.
 */
export async function importTopics(user, cycleId, buffer, { status = E.BACHELOR_TOPIC_STATUS.DRAFT } = {}) {
  const cycle = await loadCycle(cycleId);
  if (cycleStage(cycle) === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(409, 'Topics can\'t be added to a released cycle.');
  if (![E.BACHELOR_TOPIC_STATUS.DRAFT, E.BACHELOR_TOPIC_STATUS.OPEN].includes(status)) throw httpError(400, 'status must be draft or open.');
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw httpError(400, 'Choose an .xlsx file to upload.');
  if (buffer.length > IMPORT_LIMITS.MAX_BYTES) throw httpError(413, 'Files must be 2 MB or smaller.');

  const { rows, problems } = readSheetRows(await sheetRowsOf(buffer));
  if (problems.length) throw httpError(400, `The file could not be imported: ${problems[0].message}`, problems);
  const { topics, errors } = validateRows(rows, await referenceMaps(cycle._id));
  if (errors.length) {
    throw httpError(400, `Nothing was imported: ${errors.length} ${errors.length === 1 ? 'problem' : 'problems'} in ${new Set(errors.map((e) => e.row)).size} ${new Set(errors.map((e) => e.row)).size === 1 ? 'row' : 'rows'}.`, errors);
  }

  const by = personSnapshot(user);
  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await BachelorTopic.create(topics.map(({ values }) => ({
        ...values,
        cycle: cycle._id,
        status,
        source: E.BACHELOR_TOPIC_SOURCES.CATALOG,
        publishedAt: status === E.BACHELOR_TOPIC_STATUS.OPEN ? now : null,
        createdBy: by,
        updatedBy: by,
      })), { session, ordered: true });
    });
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, 'A topic with one of these titles was added in the meantime. Nothing was imported; upload the file again.');
    throw error;
  } finally {
    await session.endSession();
  }
  return { created: topics.length, status };
}

/** GET /api/bachelor/topics/import-template: the template workbook (with reference sheets). */
export async function templateWorkbook() {
  const [instructors, courses] = await Promise.all([
    Instructor.find({ isActive: true }).select('fullName email kind department').sort({ kind: 1, fullName: 1 }).lean(),
    Course.find({ isArchived: { $ne: true } }).select('code name').sort({ code: 1 }).lean(),
  ]);
  const book = new ExcelJS.Workbook();
  book.creator = 'GUC Compass';
  const sheet = book.addWorksheet('Topics', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, width: c.width }));
  const doctor = instructors.find((i) => i.kind === E.INSTRUCTOR_KINDS.DOCTOR);
  const ta = instructors.find((i) => i.kind === E.INSTRUCTOR_KINDS.TA);
  sheet.addRow([
    'Example: Smart Parking Finder for Campus', 'Detect free parking spots from camera images and show them in a mobile app, then measure accuracy at different times of day. (Replace this example row with your topics.)',
    'CS, DMET', doctor?.email || '', ta?.email || '', 1, 'Development', 'GUC Cairo', '', 'Python, Computer Vision', courses[0]?.code || '',
  ]);
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
  sheet.getColumn(2).alignment = { wrapText: true, vertical: 'top' };

  const help = book.addWorksheet('Instructions');
  help.columns = [{ header: 'Column', width: 24 }, { header: 'What to write', width: 100 }];
  [
    ['Title*', `${L.TITLE_MIN}-${L.TITLE_MAX} characters, unique in the cycle and in the file.`],
    ['Description*', `${L.DESCRIPTION_MIN}-${L.DESCRIPTION_MAX} characters: what the student will do and learn.`],
    ['Majors*', 'CS, DMET or both, separated by a comma.'],
    ['Supervisor Email*', 'The email of an active doctor (see the Supervisors sheet).'],
    ['Co-supervisor Email', 'Optional. The email of an active teaching assistant.'],
    ['Capacity', `How many students can take it, 1-${L.MAX_CAPACITY}. Empty = 1.`],
    ['Type*', 'Research, Development or Industry.'],
    ['Location', 'GUC Cairo (default), GUC Berlin or Company.'],
    ['Partner', 'Required for Industry topics and Company locations: the partner company.'],
    ['Skills', `Optional, up to ${L.MAX_SKILLS}, separated by commas.`],
    ['Recommended Courses', `Optional, up to ${L.MAX_RECOMMENDED_COURSES} course codes (see the Courses sheet), separated by commas.`],
    ['', 'Columns marked * are required. Only the first sheet is read. If any row has a problem, nothing is imported and every problem is listed with its row and column.'],
  ].forEach((r) => help.addRow(r));
  help.getRow(1).font = { bold: true };

  const people = book.addWorksheet('Supervisors');
  people.columns = [{ header: 'Name', width: 30 }, { header: 'Email', width: 34 }, { header: 'Role', width: 28 }, { header: 'Department', width: 14 }];
  instructors.forEach((i) => people.addRow([i.fullName, i.email, i.kind === E.INSTRUCTOR_KINDS.DOCTOR ? 'Doctor (supervisor)' : 'Teaching assistant (co-supervisor)', i.department || '']));
  people.getRow(1).font = { bold: true };
  const courseSheet = book.addWorksheet('Courses');
  courseSheet.columns = [{ header: 'Code', width: 14 }, { header: 'Name', width: 50 }];
  courses.forEach((c) => courseSheet.addRow([c.code, c.name]));
  courseSheet.getRow(1).font = { bold: true };
  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), fileName: 'bachelor-topics-template.xlsx' };
}
