// Sprint 3 B3 (Bachleor.md): reading and checking imported topic rows (no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cellText, readSheetRows, validateRows } from './bachelorImport.js';

const header = ['Title*', 'Description*', 'Majors*', 'Supervisor Email*', 'Co-supervisor Email', 'Capacity', 'Type*', 'Location', 'Partner', 'Skills', 'Recommended Courses'];
const good = ['Smart Parking Finder', 'Detect free parking spots from camera images and show them in a mobile app for students.', 'CS, dmet', 'doc@guc.edu.eg', 'ta@guc.edu.eg', 2, 'research', 'GUC Berlin', '', 'Python, CV', 'csen 905'];
const ctx = () => ({
  doctors: new Map([['doc@guc.edu.eg', { _id: 'd1', isActive: true }], ['old@guc.edu.eg', { _id: 'd2', isActive: false }]]),
  tas: new Map([['ta@guc.edu.eg', { _id: 't1', isActive: true }]]),
  courses: new Map([['CSEN 905', 'c1']]),
  takenTitleKeys: new Set(['existing topic title']),
});
const run = (...rows) => {
  const read = readSheetRows([header, ...rows]);
  return read.problems.length ? { errors: read.problems, topics: [] } : validateRows(read.rows, ctx());
};

test('B3 cell text from any exceljs value', () => {
  assert.equal(cellText({ text: 'a@guc.edu.eg', hyperlink: 'mailto:a@guc.edu.eg' }), 'a@guc.edu.eg');
  assert.equal(cellText({ richText: [{ text: 'Rich ' }, { text: 'text' }] }), 'Rich text');
  assert.equal(cellText({ formula: '1+1', result: 2 }), '2');
  assert.equal(cellText(3), '3');
  assert.equal(cellText(null), '');
});

test('B3 a good row becomes a topic with normalised values', () => {
  const { topics, errors } = run(good);
  assert.deepEqual(errors, []);
  const [t] = topics;
  assert.equal(t.row, 2);
  assert.deepEqual(t.values.majors, ['CS', 'DMET']);
  assert.deepEqual([t.values.supervisor, t.values.coSupervisor, t.values.capacity, t.values.type, t.values.location], ['d1', 't1', 2, 'research', 'guc_berlin']);
  assert.deepEqual(t.values.recommendedCourses, ['c1'], 'course codes are matched however they are typed');
  assert.deepEqual(t.values.skills, ['Python', 'CV']);
});

test('B3 headers are case-insensitive, the * is optional, empty rows are skipped', () => {
  const read = readSheetRows([header.map((h) => h.replace('*', '').toUpperCase()), good, [], ['', '', '']]);
  assert.equal(read.rows.length, 1);
});

test('B3 a missing required column is reported on row 1', () => {
  const { problems } = readSheetRows([header.filter((h) => h !== 'Type*'), good]);
  assert.deepEqual(problems.map((e) => [e.row, e.column]), [[1, 'Type']]);
});

test('B3 every problem is listed with its row and column; nothing is imported', () => {
  const bad = [...good];
  bad[0] = 'abc';            // title too short
  bad[3] = 'old@guc.edu.eg'; // inactive doctor
  bad[6] = 'Thesis';         // unknown type
  bad[10] = 'CSEN 999';      // unknown course
  const industry = [...good];
  industry[0] = 'Industry Without Partner';
  industry[6] = 'Industry';
  const { topics, errors } = run(good, bad, industry);
  assert.equal(topics.length, 0, 'all or nothing');
  const where = errors.map((e) => `${e.row}:${e.column}`);
  assert.ok(where.includes('3:Title') && where.includes('3:Supervisor Email') && where.includes('3:Type') && where.includes('3:Recommended Courses'), where.join(' '));
  assert.ok(where.includes('4:Partner'), 'industry needs a partner');
});

test('B3 duplicate titles: against the cycle and inside the file', () => {
  const taken = [...good]; taken[0] = 'Existing  Topic title';
  const twice = [...good];
  const { errors } = run(good, taken, twice);
  assert.deepEqual(errors.map((e) => [e.row, e.message]), [[3, 'A topic with this title already exists in this cycle.'], [4, 'Same title as row 2.']]);
});

test('B3 an empty sheet and too many rows are refused', () => {
  assert.match(readSheetRows([header]).problems[0].message, /no topics/);
  const many = Array.from({ length: 301 }, (_, i) => [`Topic number ${i}`]);
  assert.match(readSheetRows([header, ...many]).problems[0].message, /At most 300/);
});
