// Req 29: editing a template starts from the lectures it already has. When a study group has several lectures,
// the preview and the update must both keep the template's own pick unless the Coordinator chooses another one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editLecturePicks, lecturePicksOf } from './scheduleGroupService.js';

const COURSE_A = 'a'.repeat(24);
const COURSE_B = 'b'.repeat(24);
const LEC_1 = '1'.repeat(24);
const LEC_4 = '4'.repeat(24);
const LEC_B = '9'.repeat(24);

// Course A has two lectures for the group (Lec 1, Lec 4); course B has one.
const parts = {
  lectures: new Map([
    [COURSE_A, [{ _id: LEC_1 }, { _id: LEC_4 }]],
    [COURSE_B, [{ _id: LEC_B }]],
  ]),
};
const template = {
  entries: [
    { course: COURSE_A, sections: { lecture: LEC_1 } },
    { course: COURSE_B, sections: { lecture: LEC_B } },
  ],
};

test('without new choices, an edit keeps the template\'s own lectures', () => {
  assert.deepEqual(editLecturePicks(template, parts), { [COURSE_A]: LEC_1, [COURSE_B]: LEC_B });
  assert.deepEqual(editLecturePicks(template, parts, {}), lecturePicksOf(template, parts));
});

test('a new choice replaces only that course\'s lecture', () => {
  assert.deepEqual(editLecturePicks(template, parts, { [COURSE_A]: LEC_4 }), { [COURSE_A]: LEC_4, [COURSE_B]: LEC_B });
});

test('a stored lecture that is no longer the group\'s is dropped, so it is chosen again', () => {
  const retagged = { lectures: new Map([[COURSE_A, [{ _id: LEC_4 }]], [COURSE_B, [{ _id: LEC_B }]]]) };
  assert.deepEqual(editLecturePicks(template, retagged), { [COURSE_B]: LEC_B });
});
