import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDevDeadlines, effectiveDeadline, warnDevDeadlines } from './devDeadlines.js';
import AcademicTerm from '../models/AcademicTerm.js';

const term = {
  advisingDeadline: new Date('2026-10-14T21:59:59Z'),
  swapDeadline: new Date('2026-10-13T21:59:59Z'),
  termEnd: new Date('2027-01-31T00:00:00Z'),
};
const dev = (value, extra = {}) => ({ DEV_DEADLINES_OPEN: value, ...extra });

test('no setting: the stored deadlines apply', () => {
  assert.equal(parseDevDeadlines({}).opened.size, 0);
  assert.equal(effectiveDeadline(term, 'advisingDeadline', {}), term.advisingDeadline);
  assert.equal(effectiveDeadline(term, 'swapDeadline', dev('')), term.swapDeadline);
});

test('opens only the named deadlines, until the term end', () => {
  assert.equal(effectiveDeadline(term, 'advisingDeadline', dev('advising')), term.termEnd);
  assert.equal(effectiveDeadline(term, 'swapDeadline', dev('advising')), term.swapDeadline);
  assert.equal(effectiveDeadline(term, 'swapDeadline', dev(' Swap ')), term.termEnd);
});

test('"all" and lists open both', () => {
  for (const value of ['all', 'advising,swap', 'swap, advising']) {
    assert.deepEqual([...parseDevDeadlines(dev(value)).opened].sort(), ['advisingDeadline', 'swapDeadline']);
  }
});

test('never moves a deadline earlier', () => {
  const late = { ...term, advisingDeadline: new Date('2027-03-01T00:00:00Z') };
  assert.equal(effectiveDeadline(late, 'advisingDeadline', dev('all')), late.advisingDeadline);
});

test('ignored in production and inside node --test', () => {
  assert.equal(parseDevDeadlines(dev('all', { NODE_ENV: 'production' })).opened.size, 0);
  assert.equal(parseDevDeadlines(dev('all', { NODE_TEST_CONTEXT: 'child-v8' })).opened.size, 0);
  // So a DEV_DEADLINES_OPEN in a developer's .env cannot change what the other tests check.
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test sets NODE_TEST_CONTEXT');
});

test('unknown names are reported, not opened', () => {
  const { opened, unknown } = parseDevDeadlines(dev('advsing,swap'));
  assert.deepEqual([...opened], ['swapDeadline']);
  assert.deepEqual(unknown, ['advsing']);
});

test('startup warning lists what is open and any typos', () => {
  const printed = [];
  warnDevDeadlines(dev('swap,oops'), (line) => printed.push(line));
  assert.equal(printed.length, 2);
  assert.match(printed[0], /swapDeadline stay open/);
  assert.match(printed[1], /oops/);
  assert.deepEqual(warnDevDeadlines({}, () => assert.fail('nothing to print')), []);
});

test('AcademicTerm: closesAt virtuals equal the stored deadlines without the setting', () => {
  const doc = new AcademicTerm({ ...term, academicYear: '2026/2027', season: 'winter' });
  assert.equal(doc.advisingClosesAt.getTime(), term.advisingDeadline.getTime());
  assert.equal(doc.swapClosesAt.getTime(), term.swapDeadline.getTime());
  assert.equal(doc.isBeforeAdvisingDeadline(new Date('2026-10-15T00:00:00Z')), false);
  assert.ok(doc.toJSON().advisingClosesAt, 'sent to the frontend with the term');
});
