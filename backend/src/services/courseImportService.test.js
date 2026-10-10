import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import app from '../app.js';
import Course from '../models/Course.js';
import { User } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';
import { parseCourseCsv, prepareCourseImport, importCoursesCsv } from './courseImportService.js';

// Keep the agreed file format independent of the implementation's header list.
const HEADERS = ['code', 'name', 'lecture_hours', 'tut_hours', 'lab_hours', 'type', 'faculty', 'placements', 'offering_seasons', 'prerequisites'];
const adminId = new mongoose.Types.ObjectId();
const defaults = { code: 'CSEN 101', name: 'Example Course', lecture_hours: '2', tut_hours: '2', lab_hours: '0', type: 'core', faculty: 'MET', placements: '5:DMET;7:CS', offering_seasons: 'winter;spring', prerequisites: '' };
const escapeCell = (value) => `"${String(value).replaceAll('"', '""')}"`;
function csv(records, headers = HEADERS) {
  return [headers.join(','), ...records.map((record) => headers.map((header) => escapeCell(({ ...defaults, ...record })[header] ?? '')).join(','))].join('\n');
}
const invalid = (error) => error.status === 400 && Array.isArray(error.details) && error.details.length > 0;
const prepare = (records, existing = []) => prepareCourseImport(parseCourseCsv(csv(records)), existing, adminId);

function storedCourse(code, extra = {}) {
  return Course.hydrate(new Course({
    code, name: 'Old name', courseType: 'core', creditHours: 4,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 }, faculty: 'MET',
    placements: [{ major: 'CS', semester: 1 }], offeringSeasons: ['winter'],
    createdBy: new mongoose.Types.ObjectId(), ...extra,
  }).toObject());
}

test('the agreed ten-column CSV maps tutorial hours and semester-first placements', () => {
  const [row] = parseCourseCsv(csv([{}]));
  assert.deepEqual(row.fields.contactHours, { lecture: 2, tutorial: 2, lab: 0 });
  assert.equal(row.fields.creditHours, 4);
  assert.deepEqual(row.fields.placements, [{ semester: 5, major: 'DMET' }, { semester: 7, major: 'CS' }]);
  assert.deepEqual(row.fields.offeringSeasons, ['winter', 'spring']);
  assert.deepEqual(row.prerequisiteCodes, []);
  for (const field of ['discipline', 'description', 'isBachelorProject']) assert.equal(Object.hasOwn(row.fields, field), false);
});

test('old or extra columns are rejected with header-level errors', () => {
  for (const column of ['discipline', 'description', 'is_bachelor_project']) {
    assert.throws(() => parseCourseCsv(csv([{}], [...HEADERS, column])), (error) => invalid(error)
      && error.details.some((issue) => issue.row === 1 && issue.column === column));
  }
  assert.throws(() => parseCourseCsv(csv([{}], HEADERS.map((h) => h === 'tut_hours' ? 'tutorial_hours' : h))), invalid);
});

test('quoted names, BOM, CRLF and reordered headers are supported', () => {
  const name = 'Data, "Structures"\nAdvanced';
  const [row] = parseCourseCsv('\uFEFF' + csv([{ name }], HEADERS.toReversed()).replaceAll('\n', '\r\n') + '\r\n');
  assert.equal(row.fields.name, name.replace('\n', '\r\n'));
  assert.equal(row.fields.contactHours.tutorial, 2);
});

test('empty files, malformed CSV, duplicate headers and wrong cell counts fail', () => {
  for (const content of ['', HEADERS.join(','), csv([{}]) + ',extra', HEADERS.join(',') + '\n"unclosed', csv([{}], [...HEADERS, 'code'])]) {
    assert.throws(() => parseCourseCsv(content), invalid);
  }
});

test('file size and course-count limits are enforced before import', () => {
  assert.throws(() => parseCourseCsv('x'.repeat(1024 * 1024 + 1)), { status: 413 });
  assert.throws(() => parseCourseCsv(csv(Array.from({ length: 1001 }, (_, i) => ({ code: `CSEN ${i}` })))), invalid);
});

test('duplicate codes use normalized case and whitespace and identify the later row', () => {
  assert.throws(() => parseCourseCsv(csv([{}, { code: 'csen101' }])), (error) => invalid(error)
    && error.details.some((issue) => issue.row === 3 && issue.column === 'code'));
});

test('blank, fractional, negative and nonnumeric tutorial hours identify tut_hours', () => {
  for (const tut_hours of ['', '1.5', '-1', 'NaN']) {
    assert.throws(() => parseCourseCsv(csv([{ tut_hours }])), (error) => invalid(error)
      && error.details.some((issue) => issue.column === 'tut_hours'));
  }
  assert.throws(() => parseCourseCsv(csv([{ lecture_hours: '0', tut_hours: '0' }])), invalid);
});

test('placements reject malformed pairs, repeated majors and ALL mixed with a major', () => {
  for (const placements of ['CS:5', '5:', '5:CS:extra', '5:CS;7:CS', '5:ALL;7:CS', '5:UNDECLARED']) {
    assert.throws(() => parseCourseCsv(csv([{ placements }])), invalid);
  }
  assert.deepEqual(parseCourseCsv(csv([{ placements: '1:ALL' }]))[0].fields.placements, [{ semester: 1, major: 'ALL' }]);
});

test('schema validation collects field errors from multiple rows before saving', async () => {
  await assert.rejects(prepare([
    { type: 'unknown', faculty: 'unknown', placements: '13:CS' },
    { code: 'CSEN 102', name: 'x'.repeat(201), lecture_hours: '31', offering_seasons: 'autumn' },
  ]), (error) => invalid(error) && [2, 3].every((row) => error.details.some((issue) => issue.row === row)));
});

test('updates preserve the ID, author and fields omitted from the CSV', async () => {
  const old = storedCourse('csen 101', { discipline: 'cs', description: 'Keep this', isBachelorProject: true });
  const oldId = String(old._id), creator = String(old.createdBy);
  const [{ document, isNew }] = await prepare([{}], [old]);
  assert.equal(isNew, false);
  assert.equal(String(document._id), oldId);
  assert.equal(String(document.createdBy), creator);
  assert.equal(String(document.updatedBy), String(adminId));
  assert.equal(document.discipline, 'cs');
  assert.equal(document.description, 'Keep this');
  assert.equal(document.isBachelorProject, true);
  assert.equal(document.name, 'Example Course');
});

test('new courses use schema defaults for fields outside the CSV and derive discipline from the code', async () => {
  const [{ document, isNew }] = await prepare([{}]);
  assert.equal(isNew, true);
  assert.equal(document.discipline, 'cs');
  assert.equal(document.isBachelorProject, false);
});

test('preserved language-course discipline still enforces tutorial-only hours', async () => {
  const languageCourse = () => storedCourse('CSEN 101', {
    discipline: 'english', creditHours: 2, contactHours: { lecture: 0, tutorial: 2, lab: 0 },
  });
  await assert.rejects(prepare([{}], [languageCourse()]), invalid);
  const [{ document }] = await prepare([{ lecture_hours: '0' }], [languageCourse()]);
  assert.equal(document.contactHours.lecture, 0);
});

test('prerequisites resolve both catalogue courses and later CSV rows', async () => {
  const old = storedCourse('MATH 101');
  const docs = await prepare([{ prerequisites: 'math101;csen102' }, { code: 'CSEN 102' }], [old]);
  assert.deepEqual(docs[0].document.prerequisites.map(String), [String(old._id), String(docs[1].document._id)]);
});

test('missing, archived and self prerequisites cannot be imported', async () => {
  await assert.rejects(prepare([{ prerequisites: 'CSEN 999' }]), invalid);
  await assert.rejects(prepare([{ prerequisites: 'CSEN 999' }], [storedCourse('CSEN 999', { isArchived: true })]), invalid);
  await assert.rejects(prepare([{ prerequisites: 'CSEN 101' }]), invalid);
  await assert.rejects(prepare([{}], [storedCourse('CSEN 101', { isArchived: true })]), invalid);
});

test('cycles are checked against the resulting graph including unchanged courses', async () => {
  await assert.rejects(prepare([{ prerequisites: 'CSEN 102' }, { code: 'CSEN 102', prerequisites: 'CSEN 101' }]), invalid);
  const first = storedCourse('CSEN 101');
  const second = storedCourse('CSEN 102', { prerequisites: [first._id] });
  await assert.rejects(prepare([{ prerequisites: 'CSEN 102' }], [first, second]), invalid);
  // A batch that removes the old reverse edge is valid.
  const result = await prepare([{ prerequisites: 'CSEN 102' }, { code: 'CSEN 102', prerequisites: '' }], [first, second]);
  assert.equal(result[1].document.prerequisites.length, 0);
});

function mockStorage(t, existing = []) {
  const session = {};
  const writes = [];
  t.mock.method(mongoose.connection, 'transaction', async (callback) => callback(session));
  t.mock.method(Course, 'find', () => ({ session: async (value) => { assert.equal(value, session); return existing; } }));
  t.mock.method(Course.prototype, 'save', async function (options) {
    assert.equal(options.session, session);
    writes.push(this);
    return this;
  });
  return writes;
}

test('an invalid later row prevents all saves', async (t) => {
  const writes = mockStorage(t);
  await assert.rejects(importCoursesCsv(csv([{}, { code: 'CSEN 102', type: 'invalid' }]), adminId), invalid);
  assert.equal(writes.length, 0);
});

test('creates and updates share a transaction and return accurate counts', async (t) => {
  const existing = storedCourse('CSEN 101');
  const writes = mockStorage(t, [existing]);
  assert.deepEqual(await importCoursesCsv(csv([{}, { code: 'CSEN 102' }]), adminId), { created: 1, updated: 1 });
  assert.equal(writes.length, 2);
  assert.equal(String(writes[0]._id), String(existing._id));
});

test('a database write failure escapes the transaction callback for rollback', async (t) => {
  mockStorage(t);
  let saves = 0;
  t.mock.method(Course.prototype, 'save', async function () {
    if (++saves === 2) throw new Error('Write failed');
    return this;
  });
  await assert.rejects(importCoursesCsv(csv([{}, { code: 'CSEN 102' }]), adminId), { message: 'Write failed' });
  assert.equal(saves, 2);
});

test('unsupported transactions fail without falling back to individual writes', async (t) => {
  t.mock.method(mongoose.connection, 'transaction', async () => { throw Object.assign(new Error('Unsupported'), { code: 20 }); });
  const save = t.mock.method(Course.prototype, 'save', async () => assert.fail('Must not save'));
  await assert.rejects(importCoursesCsv(csv([{}]), adminId), { status: 503 });
  assert.equal(save.mock.callCount(), 0);
});

async function requestFor(t, role) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'course-import-tests-only';
  const user = { _id: adminId, role, isActive: true, tokenVersion: 0 };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  let cookie;
  setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  return async (body, { authenticated = true, type = 'text/csv' } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/courses/import`, {
      method: 'POST', headers: { 'content-type': type, ...(authenticated ? { cookie } : {}) }, body,
    });
    return { status: response.status, body: await response.json() };
  };
}

for (const role of ['student', 'advisor', 'coordinator']) {
  test(`the import endpoint rejects ${role} and anonymous callers`, async (t) => {
    const request = await requestFor(t, role);
    assert.equal((await request(csv([{}]))).status, 403);
    assert.equal((await request(csv([{}]), { authenticated: false })).status, 401);
  });
}

test('administrator upload accepts the agreed CSV and returns row errors for invalid data', async (t) => {
  const request = await requestFor(t, 'administrator');
  const writes = mockStorage(t);
  const success = await request(csv([{}]));
  assert.equal(success.status, 200);
  assert.equal(success.body.created, 1);
  const failure = await request(csv([{ tut_hours: '-1' }]));
  assert.equal(failure.status, 400);
  assert(failure.body.details.some((issue) => issue.row === 2 && issue.column === 'tut_hours'));
  assert.equal(writes.length, 1);
  assert.equal((await request('{}', { type: 'application/json' })).status, 415);
  assert.equal((await request('x'.repeat(1024 * 1024 + 1))).status, 413);
});

const sampleCsv = (name) => readFile(new URL(`../../../samples/course-import/${name}`, import.meta.url), 'utf8');

// Each case changes only one field so another validation error cannot hide a
// missing check. The valid first row must also remain unsaved on rejection.
for (const [label, column, value] of [
  ['nonexistent faculty', 'faculty', 'DOES_NOT_EXIST'],
  ['a major used as a faculty', 'faculty', 'CS'],
  ['multiple faculties in one cell', 'faculty', 'MET;DOES_NOT_EXIST'],
  ['blank faculty', 'faculty', ''],
  ['autumn season', 'offering_seasons', 'autumn'],
  ['autumn mixed with valid seasons', 'offering_seasons', 'winter;autumn;spring'],
  ['fall season alias', 'offering_seasons', 'fall'],
  ['blank seasons', 'offering_seasons', ''],
  ['an empty season list entry', 'offering_seasons', 'winter;;spring'],
  ['a comma instead of the season separator', 'offering_seasons', 'winter,spring'],
  ['unknown course type', 'type', 'mandatory'],
  ['blank course type', 'type', ''],
  ['unknown placement major', 'placements', '5:UNKNOWN'],
  ['semester below the minimum', 'placements', '0:CS'],
  ['semester above the maximum', 'placements', '13:DMET'],
  ['fractional semester', 'placements', '1.5:CS'],
  ['malformed course code', 'code', '123INVALID'],
  ['blank course name', 'name', ''],
  ['course name longer than 200 characters', 'name', 'x'.repeat(201)],
]) {
  test(`the import endpoint rejects ${label} with the CSV row and column`, async (t) => {
    const request = await requestFor(t, 'administrator');
    const writes = mockStorage(t);
    const response = await request(csv([{}, { code: 'CSEN 102', [column]: value }]));
    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert.match(response.body.message, /No courses were imported/);
    assert(response.body.details.some((issue) => issue.row === 3
      && issue.column === column && issue.message.length > 0), JSON.stringify(response.body));
    assert.equal(writes.length, 0, 'Neither the valid nor the invalid row should be saved');
  });
}

for (const [type, season] of [['core', 'winter'], ['elective', 'spring'], ['huma', 'summer']]) {
  test(`the import endpoint accepts MET, ${type}, and ${season} after trimming and normalizing case`, async (t) => {
    const request = await requestFor(t, 'administrator');
    const writes = mockStorage(t);
    const response = await request(csv([{
      faculty: ' met ', type: ` ${type.toUpperCase()} `,
      offering_seasons: ` ${season.toUpperCase()} `,
    }]));
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.created, 1);
    assert.equal(response.body.updated, 0);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].faculty, 'MET');
    assert.equal(writes[0].courseType, type);
    assert.deepEqual([...writes[0].offeringSeasons], [season]);
  });
}

test('downloadable CSV samples create, reimport and update courses through the endpoint', async (t) => {
  const request = await requestFor(t, 'administrator');
  const existing = [];
  const writes = mockStorage(t, existing);
  const content = await sampleCsv('01-valid-courses.csv');
  const created = await request(content);
  assert.equal(created.status, 200);
  assert.equal(created.body.created, 6);
  assert.equal(created.body.updated, 0);
  assert.equal(writes.length, 6);

  const byCode = new Map(writes.map((course) => [course.code, course]));
  assert.equal(byCode.get('CSVTEST 902').name, 'CSV Test Data Structures, Algorithms and Practice');
  assert.deepEqual(byCode.get('CSVTEST 905').prerequisites.map(String), [
    String(byCode.get('CSVTEST 902')._id), String(byCode.get('CSVTEST 906')._id),
  ]);
  // Emulate reloading saved documents without connecting to the application's database.
  existing.push(...writes.map((course) => Course.hydrate(course.toObject())));
  writes.length = 0;
  const repeated = await request(content);
  assert.equal(repeated.status, 200);
  assert.equal(repeated.body.created, 0);
  assert.equal(repeated.body.updated, 6);
  assert.equal(writes.length, 6);
  for (const course of writes) assert.equal(String(course._id), String(byCode.get(course.code)._id));

  writes.length = 0;
  const updated = await request(await sampleCsv('02-update-course.csv'));
  assert.equal(updated.status, 200);
  assert.equal(updated.body.created, 0);
  assert.equal(updated.body.updated, 1);
  assert.equal(writes.length, 1);
  assert.equal(String(writes[0]._id), String(byCode.get('CSVTEST 901')._id));
  assert.equal(writes[0].name, 'CSV Test Programming Foundations Updated');
  assert.equal(writes[0].contactHours.lab, 0);
  assert.equal(writes[0].creditHours, 4);
  assert.deepEqual(writes[0].placements.toObject(), [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 2 }]);
  assert.deepEqual([...writes[0].offeringSeasons], ['winter', 'spring', 'summer']);
});

test('downloadable invalid CSV reports schema errors and never saves its valid first row', async (t) => {
  const request = await requestFor(t, 'administrator');
  const writes = mockStorage(t);
  const response = await request(await sampleCsv('03-invalid-courses.csv'));
  assert.equal(response.status, 400);
  for (const [row, column] of [[3, 'type'], [3, 'placements'], [4, 'offering_seasons']]) {
    assert(response.body.details.some((issue) => issue.row === row && issue.column === column), JSON.stringify(response.body.details));
  }
  assert.equal(writes.length, 0);
});

for (const [file, issues] of [
  ['04-duplicate-codes.csv', [[3, 'code', /Duplicate course code CSVTEST 921/]]],
  ['05-missing-prerequisite.csv', [[2, 'prerequisites', /CSVTEST 999.*was not found/]]],
  ['06-prerequisite-cycle.csv', [[2, 'prerequisites', /cycle/], [3, 'prerequisites', /cycle/]]],
  ['07-missing-header.csv', [[1, 'tut_hours', /Required column is missing/]]],
  ['08-malformed-quotes.csv', [[2, 'file', /Malformed CSV/]]],
  ['10-invalid-hours.csv', [
    [2, 'tut_hours', /whole number/],
    [3, 'tut_hours', /whole number/],
    [4, 'lecture_hours/tut_hours/lab_hours', /at least one/],
  ]],
  ['11-invalid-faculties.csv', [[3, 'faculty', /DOES_NOT_EXIST/], [4, 'faculty', /CS/]]],
  ['12-invalid-offering-seasons.csv', [
    [3, 'offering_seasons', /autumn/],
    [4, 'offering_seasons', /autumn/],
    [5, 'offering_seasons', /fall/],
  ]],
  ['13-invalid-course-types.csv', [[3, 'type', /mandatory/], [4, 'type', /optional/]]],
  ['14-invalid-semesters.csv', [[3, 'placements', /minimum/], [4, 'placements', /maximum/]]],
]) {
  test(`${file} returns actionable row errors without saving any courses`, async (t) => {
    const request = await requestFor(t, 'administrator');
    const writes = mockStorage(t);
    const response = await request(await sampleCsv(file));
    assert.equal(response.status, 400);
    assert.match(response.body.message, /No courses were imported/);
    for (const [row, column, message] of issues) {
      assert(response.body.details.some((issue) => issue.row === row
        && issue.column === column && message.test(issue.message)), JSON.stringify(response.body));
    }
    assert.equal(writes.length, 0);
  });
}

test('quoted Unicode sample preserves names and resolves prerequisites with reordered headers', async (t) => {
  const request = await requestFor(t, 'administrator');
  const writes = mockStorage(t);
  const response = await request(await sampleCsv('09-valid-quoted-unicode.csv'));
  assert.equal(response.status, 200);
  assert.equal(response.body.created, 2);
  assert.equal(response.body.updated, 0);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].code, 'CSVTEST 971');
  assert.equal(writes[0].name, 'CSV Test "Quoted", مقدمة البرمجة');
  assert.equal(writes[0].faculty, 'MET');
  assert.equal(writes[0].courseType, 'core');
  assert.deepEqual([...writes[0].offeringSeasons], ['winter', 'spring']);
  assert.deepEqual(writes[0].placements.toObject(), [{ major: 'ALL', semester: 1 }]);
  assert.equal(writes[1].name.replaceAll('\r\n', '\n'), 'CSV Test Multiline\nCourse');
  assert.deepEqual(writes[1].prerequisites.map(String), [String(writes[0]._id)]);
});

test('a concurrent duplicate write returns a retryable conflict through the endpoint', async (t) => {
  const request = await requestFor(t, 'administrator');
  mockStorage(t);
  t.mock.method(Course.prototype, 'save', async () => {
    throw Object.assign(new Error('Duplicate key'), { code: 11000 });
  });
  const response = await request(await sampleCsv('01-valid-courses.csv'));
  assert.equal(response.status, 409);
  assert.match(response.body.message, /catalogue changed during import/);
  assert.match(response.body.message, /No courses were imported/);
});
