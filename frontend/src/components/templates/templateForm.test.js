// Run from frontend/: node --test src/components/templates/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tutorialName, tutorialRange, tutorialAsChosen, toGridEvents, meetingsText,
} from './templateForm.js';

const meeting = (day, startTime, endTime, room = 'H1') => ({ day, startTime, endTime, room });
const tutorial = {
  number: 3,
  seatsLeft: 20,
  courses: [
    {
      course: { id: 'c1', code: 'CSEN 501', name: 'Databases', creditHours: 6 },
      sections: {
        lecture: { id: 'l1', label: 'Lec 1', meetings: [meeting('SUN', '08:15', '09:45')], instructor: 'Dr. A' },
        tutorial: { id: 't3', label: 'Tut 3', meetings: [meeting('MON', '11:45', '13:15', 'C7.1')] },
        lab: null,
      },
    },
    {
      course: { id: 'c2', code: 'MATH 501', name: 'Math', creditHours: 4 },
      sections: { lecture: { id: 'l2', label: 'Lec 1', meetings: [meeting('SAT', '08:15', '09:45')] }, tutorial: null, lab: null },
    },
  ],
};

test('tutorial names and ranges', () => {
  assert.equal(tutorialName(3), 'Tutorial 3');
  assert.equal(tutorialName(null), 'Timetable');
  assert.equal(tutorialRange([]), 'No tutorials yet');
  assert.equal(tutorialRange([7]), 'Tutorial 7');
  assert.equal(tutorialRange([3, 1, 2]), 'Tutorials 1–3');
  assert.equal(tutorialRange([1, 3, 4]), 'Tutorials 1, 3, 4');
});

test('a tutorial becomes rows and grid events, skipping empty components', () => {
  const rows = tutorialAsChosen(tutorial);
  assert.deepEqual(rows.map((r) => `${r.course.code} ${r.type}`), ['CSEN 501 lecture', 'CSEN 501 tutorial', 'MATH 501 lecture']);
  const events = toGridEvents(rows);
  assert.equal(events.length, 3);
  assert.deepEqual(
    { code: events[1].courseCode, type: events[1].type, slot: events[1].slotLabel, day: events[1].day, room: events[1].room },
    { code: 'CSEN 501', type: 'tutorial', slot: 'Tut 3', day: 'MON', room: 'C7.1' },
  );
  assert.deepEqual(events[0].sectionInstructor, { fullName: 'Dr. A' });
  assert.deepEqual(tutorialAsChosen(null), []);
});

test('meetings text', () => {
  assert.equal(meetingsText(tutorial.courses[0].sections.tutorial), 'Mon 11:45-13:15 · C7.1');
});
