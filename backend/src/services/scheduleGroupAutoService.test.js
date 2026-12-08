import test from 'node:test';
import assert from 'node:assert/strict';
import { pickBestLecturesForGroup } from './scheduleGroupAutoService.js';

function sec(id, type, groupNumber, meetings, studyGroup = 1) {
  return { _id: id, type, groupNumber, studyGroup, meetings };
}

test('pickBestLecturesForGroup chooses conflict-free lectures across all tutorials and minimizes idle gaps', () => {
  const c1 = { _id: 'c1', code: 'CSEN 501', requiredComponents: ['lecture', 'tutorial'] };
  const c2 = { _id: 'c2', code: 'MATH 501', requiredComponents: ['lecture', 'tutorial'] };

  // c1 has 2 lectures: l1 clashes with Tutorial 2 of c2! l2 is clash-free across both tutorials.
  const c1L1 = sec('c1-l1', 'lecture', 1, [{ day: 'SUN', startMinute: 495, endMinute: 585 }]);
  const c1L2 = sec('c1-l2', 'lecture', 2, [{ day: 'MON', startMinute: 495, endMinute: 585 }]);

  // c2 has 2 lectures: l1 is on MON P2 (compact next to c1L2, 0 gap), l2 is on WED P5 (extra day + gap).
  const c2L1 = sec('c2-l1', 'lecture', 1, [{ day: 'MON', startMinute: 600, endMinute: 690 }]);
  const c2L2 = sec('c2-l2', 'lecture', 2, [{ day: 'WED', startMinute: 945, endMinute: 1035 }]);

  const parts = {
    groupNumber: 1,
    tutorialNumbers: [1, 2],
    templateCourses: [{ course: c1 }, { course: c2 }],
    lectures: new Map([
      ['c1', [c1L1, c1L2]],
      ['c2', [c2L1, c2L2]],
    ]),
    sections: [
      c1L1, c1L2, c2L1, c2L2,
      sec('c1-t1', 'tutorial', 1, [{ day: 'TUE', startMinute: 495, endMinute: 585 }]),
      sec('c2-t1', 'tutorial', 1, [{ day: 'TUE', startMinute: 600, endMinute: 690 }]),
      sec('c1-t2', 'tutorial', 2, [{ day: 'TUE', startMinute: 495, endMinute: 585 }]),
      // Tutorial 2 of c2 sits on SUN P1 -> blocks c1L1!
      sec('c2-t2', 'tutorial', 2, [{ day: 'SUN', startMinute: 495, endMinute: 585 }]),
    ],
  };

  const result = pickBestLecturesForGroup(parts);
  assert.equal(result.complete, true);
  assert.equal(result.lectures.c1, 'c1-l2');
  assert.equal(result.lectures.c2, 'c2-l1');
});

test('pickBestLecturesForGroup honors locked existing picks', () => {
  const c1 = { _id: 'c1', code: 'CSEN 501', requiredComponents: ['lecture'] };
  const l1 = sec('l1', 'lecture', 1, [{ day: 'SAT', startMinute: 495, endMinute: 585 }]);
  const l2 = sec('l2', 'lecture', 2, [{ day: 'SUN', startMinute: 495, endMinute: 585 }]);
  const parts = {
    groupNumber: 1,
    tutorialNumbers: [1],
    templateCourses: [{ course: c1 }],
    lectures: new Map([['c1', [l1, l2]]]),
    sections: [l1, l2],
  };

  const result = pickBestLecturesForGroup(parts, { c1: 'l2' });
  assert.equal(result.lectures.c1, 'l2');
});
