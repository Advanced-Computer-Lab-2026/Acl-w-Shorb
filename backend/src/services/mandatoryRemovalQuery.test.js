// Unit tests for the Req 65-67 query parsing and search (no database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRemovalFilter, parseRemovalQuery, removalSearchClauses, REMOVAL_LIST_LIMITS,
} from './mandatoryRemovalService.js';

const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status || e.statusCode || 500; } };

test('parseRemovalQuery defaults: page 1, default page size, nothing filtered', () => {
  const q = parseRemovalQuery({});
  assert.equal(q.page, 1);
  assert.equal(q.pageSize, REMOVAL_LIST_LIMITS.PAGE_SIZE);
  assert.equal(q.skip, 0);
  assert.deepEqual(buildRemovalFilter(q), {});
});

test('parseRemovalQuery rejects bad values with 400', () => {
  const bad = [
    { status: 'done' }, { advisor: 'abc' }, { advisor: '123456789012' }, { course: 'x' }, { termId: 'x' },
    { from: '2026-02-30' }, { from: '14/11/2026' }, { to: '2026-13-01' },
    { from: '2026-11-15', to: '2026-11-14' },
    { page: '0' }, { page: '-1' }, { page: '1.5' }, { pageSize: String(REMOVAL_LIST_LIMITS.MAX_PAGE_SIZE + 1) },
    { search: 'x'.repeat(REMOVAL_LIST_LIMITS.SEARCH + 1) }, { search: ['a', 'b'] }, { status: ['pending'] },
  ];
  bad.forEach((query) => assert.equal(status(() => parseRemovalQuery(query)), 400, JSON.stringify(query)));
});

test('parseRemovalQuery trims, ignores blanks and computes skip', () => {
  const q = parseRemovalQuery({ search: '  58-12  ', status: ' ', page: '3', pageSize: '10' });
  assert.equal(q.search, '58-12');
  assert.equal(q.status, undefined);
  assert.equal(q.skip, 20);
});

test('buildRemovalFilter: status, advisor, term and Cairo-day date range (to is inclusive)', () => {
  const advisor = '64b000000000000000000001';
  const termId = '64b000000000000000000002';
  const f = buildRemovalFilter(parseRemovalQuery({
    status: 'approved', advisor, termId, from: '2026-11-14', to: '2026-11-14',
  }));
  assert.equal(f['decision.status'], 'approved');
  assert.equal(String(f['requestedBy.user']), advisor);
  assert.equal(String(f.term), termId);
  // Cairo is UTC+2 in November: the day 14 Nov runs 13 Nov 22:00Z -> 14 Nov 22:00Z.
  assert.equal(f.createdAt.$gte.toISOString(), '2026-11-13T22:00:00.000Z');
  assert.equal(f.createdAt.$lt.toISOString(), '2026-11-14T22:00:00.000Z');
  // Summer time (UTC+3) is handled too.
  const summer = buildRemovalFilter(parseRemovalQuery({ from: '2026-07-01' }));
  assert.equal(summer.createdAt.$gte.toISOString(), '2026-06-30T21:00:00.000Z');
});

test('buildRemovalFilter: course filter matches the requested course id', () => {
  const course = '64b000000000000000000003';
  const f = buildRemovalFilter(parseRemovalQuery({ course }));
  assert.deepEqual(Object.keys(f), ['course']);
  assert.equal(String(f.course), course);
});

test('removalSearchClauses: student ID and email, normalised course code, Advisor name and email; regex-safe', () => {
  const match = (search, field, value) => {
    const clause = removalSearchClauses(search).find((c) => c[field]);
    return new RegExp(clause[field].$regex, clause[field].$options).test(value);
  };
  assert.ok(match('58-12', 'studentSnapshot.studentId', '58-1234'));
  assert.ok(match('Malak.Hossam@student', 'studentSnapshot.email', 'malak.hossam@student.guc.edu.eg'));
  assert.ok(match('csen701', 'courseCode', 'CSEN 701'));
  assert.ok(match('CSEN  701', 'courseCode', 'CSEN 701'));
  assert.ok(match('csen 7', 'courseCode', 'CSEN 701'));
  assert.ok(match('701', 'courseCode', 'CSEN 701'));
  assert.ok(!match('csen701', 'courseCode', 'CSEN 702'));
  assert.ok(match('mona   ali', 'requestedBy.fullName', 'Dr. Mona Ali'));
  assert.ok(match('MONA.ALI@guc', 'requestedBy.email', 'mona.ali@guc.edu.eg'));
  assert.ok(!match('mona.ali', 'requestedBy.email', 'monaXali@guc.edu.eg'), 'dot is literal');
  // Regex metacharacters are escaped, so no error and no match-everything.
  assert.doesNotThrow(() => removalSearchClauses('(.*'));
  assert.ok(!match('.*', 'studentSnapshot.studentId', '58-1234'));
});
