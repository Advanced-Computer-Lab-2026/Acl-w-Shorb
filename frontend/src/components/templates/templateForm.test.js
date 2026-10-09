// Run from frontend/: node --test src/components/templates/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptySelection, selectionFromTemplate, chosenSections, toEntries, missingPicks, findClashes, toGridEvents, entriesAsChosen,
} from './templateForm.js';

const meeting = (day, start, end, room = 'H1') => ({
  day, startMinute: start, endMinute: end, startTime: `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')}`, endTime: 'x', room,
});
const courses = [
  {
    course: { id: 'c1', code: 'CSEN 501', name: 'Databases', creditHours: 6 },
    requiredComponents: ['lecture', 'tutorial'],
    sections: {
      lecture: [{ id: 'l1', label: 'Lec 1', meetings: [meeting('SUN', 495, 585)] }],
      tutorial: [{ id: 't1', label: 'Tut 1', meetings: [meeting('MON', 705, 795)] }, { id: 't2', label: 'Tut 2', meetings: [meeting('SUN', 495, 585)] }],
      lab: [],
    },
  },
  {
    course: { id: 'c2', code: 'MATH 501', name: 'Math', creditHours: 4 },
    requiredComponents: ['lecture'],
    sections: { lecture: [{ id: 'l2', label: 'Lec 1', meetings: [meeting('SAT', 495, 585)] }], tutorial: [], lab: [] },
  },
];

test('empty selection has a blank row per course and everything missing', () => {
  const sel = emptySelection(courses);
  assert.deepEqual(Object.keys(sel), ['c1', 'c2']);
  assert.equal(missingPicks(courses, sel).length, 3);
  assert.deepEqual(toEntries(courses, sel), []);
});

test('entries list only courses with a choice, with null for the rest', () => {
  const sel = emptySelection(courses);
  sel.c1.lecture = 'l1';
  assert.deepEqual(toEntries(courses, sel), [{ course: 'c1', sections: { lecture: 'l1', tutorial: null, lab: null } }]);
  assert.deepEqual(missingPicks(courses, sel).map((m) => `${m.course.code} ${m.type}`), ['CSEN 501 tutorial', 'MATH 501 lecture']);
});

test('clashes are found, including Saturday, and complete choices have none', () => {
  const sel = emptySelection(courses);
  Object.assign(sel.c1, { lecture: 'l1', tutorial: 't2' });
  sel.c2.lecture = 'l2';
  const clashes = findClashes(chosenSections(courses, sel));
  assert.equal(clashes.length, 1);
  assert.match(clashes[0].message, /CSEN 501 Lec 1 clashes with CSEN 501 Tut 2 \(Sun/);
  sel.c1.tutorial = 't1';
  assert.deepEqual(findClashes(chosenSections(courses, sel)), []);
  assert.equal(missingPicks(courses, sel).length, 0);
  const events = toGridEvents(chosenSections(courses, sel));
  assert.equal(events.length, 3);
  assert.ok(events.some((e) => e.day === 'SAT' && e.courseCode === 'MATH 501'));
});

test('a saved template fills the selection and can be shown without the builder', () => {
  const template = {
    entries: [
      { course: { id: 'c1', code: 'CSEN 501' }, sections: { lecture: { id: 'l1', meetings: [] }, tutorial: { id: 't1', meetings: [] }, lab: null } },
      { course: { id: 'gone', code: 'OLD 100' }, sections: { lecture: { id: 'x', meetings: [] } } },
    ],
  };
  const sel = selectionFromTemplate(courses, template);
  assert.deepEqual(sel.c1, { lecture: 'l1', tutorial: 't1', lab: '' });
  assert.equal(sel.gone, undefined);
  assert.equal(entriesAsChosen(template.entries).length, 3);
});
