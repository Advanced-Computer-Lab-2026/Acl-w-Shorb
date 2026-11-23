// Reqs 62, 70, 71, 72, 73, 74: building an advising student's draft schedule (edge-case suite).
// Run from backend/:  node --test src/controllers/advisingDraftBuilding.test.js
//
// Part 1, "pure rules": no database, runs anywhere (eligibility rules, hour maths, guards).
// Part 2, "API": real Express app + real MongoDB. Refuses to run unless the database name starts with
//   "usms_" (your personal DB). Every fixture is tracked by _id and deleted in after(); nothing is wiped.
//
// Req 62 shows scheduling preferences through GET /students/:id/scheduling-preferences (Req 58), because the
// draft endpoint itself does not return them. The preference tests below check that endpoint and that
// preferences never block draft creation; the draft SCREEN showing them has to be checked by hand.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Schedule, ScheduleActivity, SchedulingPreference, Staff, Student,
} from '../models/index.js';
import { eligibleCoursesForSchedule } from '../services/advisingCourseEligibilityService.js';
import {
  assertCanBuildDrafts, assertDraftChangeAllowed, removeEligibleScheduleItem,
} from '../services/advisingDraftService.js';
import { creditSummary, eligibleAdditionProblems } from '../services/advisingRules.js';
import {
  api, connectDb, disconnectDb, startTestServer, stopTestServer, tokenFor,
} from './swapRequestTestUtils.js';

/* ================================================================== */
/* PART 1: pure rules (no database)                                    */
/* ================================================================== */
const hexId = (c) => c.repeat(24);
const cs5 = { major: E.MAJORS.CS, currentSemester: 5 };
const winter = { _id: hexId('f'), name: 'Winter 2026/2027', season: E.SEASONS.WINTER };

function pc(key, extra = {}) {
  return {
    _id: hexId(key),
    code: `CSEN 5${key}0`,
    name: `Course ${key}`,
    creditHours: 4,
    courseType: E.COURSE_TYPES.CORE,
    placements: [{ major: E.MAJORS.CS, semester: 5 }],
    offeringSeasons: [E.SEASONS.WINTER],
    prerequisites: [],
    isArchived: false,
    isBachelorProject: false,
    ...extra,
  };
}
const po = (course, extra = {}) => ({
  course,
  status: E.PUBLICATION_STATUS.PUBLISHED,
  eligibleGroups: [{ major: E.MAJORS.CS, semester: 5 }],
  ...extra,
});
const pa = (courseKey, result, academicYear = '2024/2025', extra = {}) => ({
  course: hexId(courseKey),
  academicYear,
  season: E.SEASONS.WINTER,
  semesterNumber: 5,
  attemptType: E.ATTEMPT_TYPES.REGULAR,
  result,
  ...extra,
});
const run = (over) => eligibleCoursesForSchedule({
  student: cs5, term: winter, offerings: [], attempts: [], ...over,
});
const codesOf = (list) => list.map((c) => c.code);

describe('pure rules', () => {
  describe('Req 70: eligible-course rules', () => {
    test('no offerings gives an empty list, and an offering whose course was filtered out is skipped', () => {
      assert.deepEqual(run({}), []);
      assert.deepEqual(run({ offerings: [{ course: null, status: 'published', eligibleGroups: [] }] }), []);
    });

    test('the latest attempt decides: failed then passed is complete, unattended then in-progress is not eligible', () => {
      const a = pc('a'); const b = pc('b'); const c = pc('c'); const d = pc('d');
      const result = run({
        offerings: [po(a), po(b), po(c), po(d)],
        attempts: [
          pa('a', E.ATTEMPT_RESULTS.FAILED, '2023/2024'), pa('a', E.ATTEMPT_RESULTS.PASSED, '2024/2025'),
          pa('b', E.ATTEMPT_RESULTS.UNATTENDED, '2023/2024'), pa('b', E.ATTEMPT_RESULTS.IN_PROGRESS, '2025/2026'),
          pa('c', E.ATTEMPT_RESULTS.FAILED, '2024/2025'),
          pa('d', E.ATTEMPT_RESULTS.UNATTENDED, '2024/2025'),
        ],
      });
      assert.deepEqual(result, [], 'passed, in-progress and failed/unattended (mandatory) courses are all hidden');
    });

    test('an approved mandatory removal makes the failed course selectable again (this term only)', () => {
      const c = pc('c');
      const attempts = [pa('c', E.ATTEMPT_RESULTS.FAILED)];
      assert.deepEqual(run({ offerings: [po(c)], attempts }), []);
      assert.deepEqual(codesOf(run({ offerings: [po(c)], attempts, approvedRemovalCourseIds: [hexId('c')] })), [c.code]);
    });

    test('prerequisites must all be PASSED: failed, unattended, in-progress, never taken, or one of two missing all block', () => {
      const prereqPassed = pc('1'); const prereqFailed = pc('2'); const prereqUnattended = pc('3');
      const prereqOngoing = pc('4'); const prereqNever = pc('5');
      const attempts = [
        pa('1', E.ATTEMPT_RESULTS.PASSED), pa('2', E.ATTEMPT_RESULTS.FAILED), pa('3', E.ATTEMPT_RESULTS.UNATTENDED),
        pa('4', E.ATTEMPT_RESULTS.IN_PROGRESS),
      ];
      const ok = pc('6', { prerequisites: [prereqPassed] });
      const needsFailed = pc('7', { prerequisites: [prereqFailed] });
      const needsUnattended = pc('8', { prerequisites: [prereqUnattended] });
      const needsOngoing = pc('9', { prerequisites: [prereqOngoing] });
      const needsNever = pc('b', { prerequisites: [prereqNever] });
      const needsTwoOneMissing = pc('c', { prerequisites: [prereqPassed, prereqNever] });
      const needsTwoPassed = pc('d', { prerequisites: [prereqPassed, pc('e')] });
      const attemptsAll = [...attempts, pa('e', E.ATTEMPT_RESULTS.PASSED)];
      const courses = [ok, needsFailed, needsUnattended, needsOngoing, needsNever, needsTwoOneMissing, needsTwoPassed];
      const result = run({ offerings: courses.map((x) => po(x)), attempts: attemptsAll });
      assert.deepEqual(codesOf(result), [ok.code, needsTwoPassed.code].sort());
    });

    test('a prerequisite that was failed once and later passed counts as passed', () => {
      const pre = pc('1'); const course = pc('2', { prerequisites: [pre] });
      const result = run({
        offerings: [po(course)],
        attempts: [pa('1', E.ATTEMPT_RESULTS.FAILED, '2023/2024'), pa('1', E.ATTEMPT_RESULTS.PASSED, '2024/2025')],
      });
      assert.deepEqual(codesOf(result), [course.code]);
    });

    test('semester progression: the offering group must equal the current semester, the placement may not be later', () => {
      const earlier = pc('1', { placements: [{ major: E.MAJORS.CS, semester: 3 }] });   // placed earlier, group = 5
      const same = pc('2');
      const later = pc('3', { placements: [{ major: E.MAJORS.CS, semester: 6 }] });     // placed later
      const groupBefore = pc('4');
      const groupAfter = pc('5');
      const result = run({
        offerings: [
          po(earlier), po(same), po(later),
          po(groupBefore, { eligibleGroups: [{ major: E.MAJORS.CS, semester: 4 }] }),
          po(groupAfter, { eligibleGroups: [{ major: E.MAJORS.CS, semester: 6 }] }),
        ],
      });
      assert.deepEqual(codesOf(result), [earlier.code, same.code].sort());
    });

    test('one matching group among several is enough; a DMET-only group hides the course from a CS student', () => {
      const multi = pc('1'); const dmet = pc('2'); const all = pc('3');
      const result = run({
        offerings: [
          po(multi, { eligibleGroups: [{ major: E.MAJORS.DMET, semester: 5 }, { major: E.MAJORS.CS, semester: 5 }] }),
          po(dmet, { eligibleGroups: [{ major: E.MAJORS.DMET, semester: 5 }] }),
          po(all, { eligibleGroups: [{ major: 'ALL', semester: 5 }] }),
        ],
      });
      assert.deepEqual(codesOf(result), [multi.code, all.code].sort());
    });

    test('an undeclared student only matches ALL groups and ALL placements', () => {
      const common = pc('1', { placements: [{ major: 'ALL', semester: 5 }] });
      const csOnlyPlacement = pc('2');
      const csGroup = pc('3', { placements: [{ major: 'ALL', semester: 5 }] });
      const result = run({
        student: { major: E.MAJORS.UNDECLARED, currentSemester: 5 },
        offerings: [
          po(common, { eligibleGroups: [{ major: 'ALL', semester: 5 }] }),
          po(csOnlyPlacement, { eligibleGroups: [{ major: 'ALL', semester: 5 }] }),
          po(csGroup, { eligibleGroups: [{ major: E.MAJORS.CS, semester: 5 }] }),
        ],
      });
      assert.deepEqual(codesOf(result), [common.code]);
    });

    test('a course with no placement for the student major is hidden; an ALL placement is a valid fallback', () => {
      const dmetOnly = pc('1', { placements: [{ major: E.MAJORS.DMET, semester: 5 }] });
      const allPlacement = pc('2', { placements: [{ major: 'ALL', semester: 5 }] });
      const noPlacements = pc('3', { placements: [] });
      assert.deepEqual(codesOf(run({ offerings: [po(dmetOnly), po(allPlacement), po(noPlacements)] })), [allPlacement.code]);
    });

    test('season: must be in offeringSeasons for the draft term; empty or missing seasons hide the course', () => {
      const winterOnly = pc('1'); const springOnly = pc('2', { offeringSeasons: [E.SEASONS.SPRING] });
      const empty = pc('3', { offeringSeasons: [] }); const missing = pc('4', { offeringSeasons: undefined });
      const offerings = [po(winterOnly), po(springOnly), po(empty), po(missing)];
      assert.deepEqual(codesOf(run({ offerings })), [winterOnly.code]);
      assert.deepEqual(codesOf(run({ offerings, term: { ...winter, season: E.SEASONS.SPRING } })), [springOnly.code]);
      assert.deepEqual(run({ offerings, term: { ...winter, season: E.SEASONS.SUMMER } }), []);
    });

    test('draft-status offerings, archived courses and the bachelor project are never listed', () => {
      const ok = pc('1'); const unpublished = pc('2'); const archived = pc('3', { isArchived: true });
      const project = pc('4', { isBachelorProject: true });
      const result = run({
        offerings: [po(ok), po(unpublished, { status: E.PUBLICATION_STATUS.DRAFT }), po(archived), po(project)],
      });
      assert.deepEqual(codesOf(result), [ok.code]);
    });

    test('courses already in the draft are hidden, a revoked item does not hide the course, pending settlement does', () => {
      const active = pc('1'); const revoked = pc('2'); const pending = pc('3'); const free = pc('4');
      const result = run({
        offerings: [po(active), po(revoked), po(pending), po(free)],
        scheduleItems: [
          { course: hexId('1'), state: E.SCHEDULE_ITEM_STATES.ACTIVE },
          { course: hexId('2'), state: E.SCHEDULE_ITEM_STATES.REVOKED },
          { course: hexId('3'), state: E.SCHEDULE_ITEM_STATES.PENDING_SETTLEMENT },
        ],
      });
      assert.deepEqual(codesOf(result), [revoked.code, free.code].sort());
    });

    test('the list is sorted by course code and each entry carries what the screen needs', () => {
      const later = pc('9'); const first = pc('1', { prerequisites: [pc('2')] });
      const [one, two] = run({
        offerings: [po(later), po(first)],
        attempts: [pa('2', E.ATTEMPT_RESULTS.PASSED)],
      });
      assert.deepEqual(codesOf([one, two]), [first.code, later.code]);
      assert.deepEqual(Object.keys(one).sort(), [
        'code', 'courseType', 'creditHours', 'id', 'name', 'prerequisites', 'recommendedSemester',
      ]);
      assert.equal(one.recommendedSemester, 5);
      assert.deepEqual(one.prerequisites, [{ code: 'CSEN 520', name: 'Course 2' }]);
      assert.deepEqual(two.prerequisites, []);
    });
  });

  describe('Req 71 / 73: hour rules', () => {
    const live = (hours, extra = {}) => ({ course: `c${hours}${Math.random()}`, creditHours: hours, ...extra });

    test('adding exactly up to the allowance is allowed, one hour over is refused', () => {
      const draft = { items: [live(12), live(12)] };
      assert.deepEqual(eligibleAdditionProblems(draft, { code: 'X 1', creditHours: 6 }, 30), []);
      const problems = eligibleAdditionProblems(draft, { code: 'X 1', creditHours: 7 }, 30);
      assert.equal(problems.length, 1);
      assert.match(problems[0], /Adding X 1 would bring the schedule to 31 of 30 allowed hours/);
    });

    test('revoked items do not use up the allowance', () => {
      const draft = { items: [live(30, { state: E.SCHEDULE_ITEM_STATES.REVOKED }), live(4)] };
      assert.deepEqual(eligibleAdditionProblems(draft, { code: 'X 1', creditHours: 20 }, 30), []);
    });

    test('no allowance defined blocks the addition with a clear message', () => {
      assert.match(eligibleAdditionProblems({ items: [] }, { code: 'X 1', creditHours: 4 }, null)[0], /No credit-hour allowance/);
    });

    test('the course label falls back from courseCode to code to "this course"', () => {
      const draft = { items: [live(30)] };
      assert.match(eligibleAdditionProblems(draft, { courseCode: 'A 1', creditHours: 4 }, 30)[0], /Adding A 1 /);
      assert.match(eligibleAdditionProblems(draft, { code: 'B 2', creditHours: 4 }, 30)[0], /Adding B 2 /);
      assert.match(eligibleAdditionProblems(draft, { creditHours: 4 }, 30)[0], /Adding this course /);
    });

    test('probation: over the limit says extra hours are impossible; with the bachelor project nothing can be added', () => {
      const draft = { items: [live(23)] };
      const over = eligibleAdditionProblems(draft, { code: 'X 1', creditHours: 2 }, 23, { canReceiveExtraHours: false });
      assert.match(over[0], /Probation students cannot receive extra hours/);
      assert.doesNotMatch(over[0], /Request approved extra hours first/);
      assert.deepEqual(eligibleAdditionProblems({ items: [live(10)] }, { code: 'X 1', creditHours: 4 }, 23, { canReceiveExtraHours: false }), []);
      const withProject = { items: [live(23, { source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT })] };
      assert.match(
        eligibleAdditionProblems(withProject, { code: 'X 1', creditHours: 1 }, 23, { canReceiveExtraHours: false })[0],
        /cannot take any course with the bachelor project/,
      );
    });
  });

  describe('Req 73: credit summary', () => {
    test('an empty or missing draft shows the whole allowance as remaining', () => {
      const expected = {
        standardAllowance: 24, approvedExtraHours: 0, allowedHours: 24, selectedHours: 0, mandatoryHours: 0,
        remainingHours: 24, hasBachelorProject: false, extraHoursNeeded: 0, uncoveredHours: 0,
      };
      assert.deepEqual(creditSummary(null, 24), expected);
      assert.deepEqual(creditSummary({ items: [] }, 24), expected);
    });

    test('no allowance defined gives null limits instead of numbers', () => {
      const summary = creditSummary({ items: [{ course: 'a', creditHours: 4 }] }, null);
      assert.equal(summary.selectedHours, 4);
      for (const key of ['allowedHours', 'remainingHours', 'extraHoursNeeded', 'uncoveredHours']) assert.equal(summary[key], null, key);
    });

    test('revoked items are ignored, pending-settlement items still count', () => {
      const summary = creditSummary({ items: [
        { course: 'a', creditHours: 6, state: E.SCHEDULE_ITEM_STATES.REVOKED },
        { course: 'b', creditHours: 4, state: E.SCHEDULE_ITEM_STATES.PENDING_SETTLEMENT },
        { course: 'c', creditHours: 3 },
      ] }, 24);
      assert.equal(summary.selectedHours, 7);
    });

    test('mandatory hours are counted separately from the selected total', () => {
      const summary = creditSummary({ items: [
        { course: 'a', creditHours: 6, isMandatory: true }, { course: 'b', creditHours: 4, isMandatory: false },
      ] }, 24);
      assert.equal(summary.mandatoryHours, 6);
      assert.equal(summary.selectedHours, 10);
      assert.equal(summary.remainingHours, 14);
    });

    test('over the allowance: remaining goes negative, extra hours needed and uncovered hours are reported', () => {
      const summary = creditSummary({ credit: { approvedExtraHours: 3 }, items: [{ course: 'a', creditHours: 30 }] }, 24);
      assert.equal(summary.allowedHours, 27);
      assert.equal(summary.remainingHours, -3);
      assert.equal(summary.extraHoursNeeded, 6);
      assert.equal(summary.uncoveredHours, 3);
      assert.equal(creditSummary({ credit: { approvedExtraHours: 6 }, items: [{ course: 'a', creditHours: 30 }] }, 24).uncoveredHours, 0);
    });

    test('with the bachelor project every companion course is extra hours', () => {
      const summary = creditSummary({ items: [
        { course: 'p', creditHours: 24, source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT }, { course: 'a', creditHours: 4 },
      ] }, 24);
      assert.equal(summary.hasBachelorProject, true);
      assert.equal(summary.extraHoursNeeded, 4);
      assert.equal(summary.uncoveredHours, 4);
    });

    test('missing or text credit hours do not produce NaN', () => {
      const summary = creditSummary({ items: [{ course: 'a' }, { course: 'b', creditHours: '4' }, { course: 'c', creditHours: 'x' }] }, 24);
      assert.equal(summary.selectedHours, 4);
      assert.equal(summary.remainingHours, 20);
    });
  });

  describe('Req 72: removal rules', () => {
    const makeDraft = (items) => ({
      items: {
        id(itemId) { return items.find((i) => i._id === itemId); },
        pull({ _id }) { items.splice(items.findIndex((i) => i._id === _id), 1); },
      },
    });

    test('removes an eligible item once; removing it again is a 404', () => {
      const items = [{ _id: 'e1', courseCode: 'CSEN 1', source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: false }];
      const draft = makeDraft(items);
      assert.equal(removeEligibleScheduleItem(draft, 'e1'), 'CSEN 1');
      assert.equal(items.length, 0);
      assert.throws(() => removeEligibleScheduleItem(draft, 'e1'), (e) => e.status === 404);
    });

    test('refuses mandatory, project, extra-hours and template items without touching the draft', () => {
      const items = [
        { _id: 'm', courseCode: 'M', source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true },
        { _id: 'flag', courseCode: 'F', source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: true },
        { _id: 'p', courseCode: 'P', source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT, isMandatory: false },
        { _id: 'x', courseCode: 'X', source: E.SCHEDULE_ITEM_SOURCES.EXTRA_HOURS, isMandatory: false },
        { _id: 't', courseCode: 'T', source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE, isMandatory: false },
      ];
      const draft = makeDraft(items);
      for (const itemId of ['m', 'flag', 'p', 'x', 't']) {
        assert.throws(() => removeEligibleScheduleItem(draft, itemId), (e) => e.status === 409, itemId);
      }
      assert.equal(items.length, 5);
    });
  });

  describe('guards for Reqs 62 and 71-74', () => {
    test('only Coordinators and Advisors in the advising system can build drafts', () => {
      assert.doesNotThrow(() => assertCanBuildDrafts({ role: E.ROLES.COORDINATOR }));
      assert.doesNotThrow(() => assertCanBuildDrafts({ role: E.ROLES.ADVISOR, advising: { isMember: true } }));
      for (const user of [
        { role: E.ROLES.ADVISOR, advising: { isMember: false } },
        { role: E.ROLES.ADVISOR },
        { role: E.ROLES.ADMINISTRATOR },
        { role: E.ROLES.STUDENT },
      ]) assert.throws(() => assertCanBuildDrafts(user), (e) => e.status === 403, JSON.stringify(user));
    });

    describe('draft change checks', () => {
      const ctxOf = (over = {}) => ({
        student: { fullName: 'Sara Example', enrollmentStatus: E.ENROLLMENT_STATUS.ACTIVE, ...over.student },
        term: {
          name: 'Winter 2026/2027', timezone: 'Africa/Cairo', termEnd: new Date('2027-02-01T00:00:00Z'),
          advisingDeadline: new Date('2027-01-15T00:00:00Z'), ...over.term,
        },
        allowance: { defined: true, message: '', ...over.allowance },
      });
      const before = new Date('2027-01-10T00:00:00Z');

      test('open term, active student and a defined allowance pass', () => {
        assert.doesNotThrow(() => assertDraftChangeAllowed(ctxOf(), before));
        assert.doesNotThrow(() => assertDraftChangeAllowed(ctxOf({ student: { enrollmentStatus: undefined } }), before));
      });

      test('the deadline instant itself is still allowed, one second later is 403', () => {
        const deadline = new Date('2027-01-15T00:00:00Z');
        assert.doesNotThrow(() => assertDraftChangeAllowed(ctxOf(), deadline));
        assert.throws(
          () => assertDraftChangeAllowed(ctxOf(), new Date(deadline.getTime() + 1000)),
          (e) => e.status === 403 && /advising deadline for Winter 2026\/2027 passed on/.test(e.message),
        );
      });

      test('an ended term is 409 and is reported before the deadline problem', () => {
        assert.throws(
          () => assertDraftChangeAllowed(ctxOf(), new Date('2027-02-02T00:00:00Z')),
          (e) => e.status === 409 && /already ended/.test(e.message),
        );
      });

      test('an inactive student is 409 with their name', () => {
        assert.throws(
          () => assertDraftChangeAllowed(ctxOf({ student: { enrollmentStatus: E.ENROLLMENT_STATUS.INACTIVE } }), before),
          (e) => e.status === 409 && /Sara Example is not actively enrolled/.test(e.message),
        );
      });

      test('an undefined allowance is 409 and tells the user to ask an administrator', () => {
        assert.throws(
          () => assertDraftChangeAllowed(ctxOf({ allowance: { defined: false, message: 'No allowance for semester 11.' } }), before),
          (e) => e.status === 409 && /No allowance for semester 11\. Ask an administrator/.test(e.message),
        );
      });
    });
  });
});

/* ================================================================== */
/* PART 2: API tests (real MongoDB)                                    */
/* ================================================================== */
const RUN = Math.random().toString(36).slice(2, 7).replace(/\d/g, 'q');
const usedNums = new Set();
const NUM = () => {
  let n;
  do n = String(10000 + Math.floor(Math.random() * 89999)); while (usedNums.has(n));
  usedNums.add(n);
  return n;
};
const created = { users: [], terms: [], courses: [], offerings: [], attempts: [] };
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

let T; let closedTerm; let endedTerm;
let advisor; let outsider; let coordinator; let admin;

const get = (user, path) => api(path, { token: user && tokenFor(user) });
const send = (method) => (user, path, json) => api(path, { token: user && tokenFor(user), method, json });
const post = send('POST');
const del = send('DELETE');
const patch = send('PATCH');
const DRAFTS = (s) => `/schedule/${s._id}/drafts`;
const ELIGIBLE = (s, scheduleId) => `/schedule/${s._id}/${scheduleId}/eligible-courses`;
const ADD = (s) => `/students/${s._id}/advising-schedule/courses`;
const REMOVE = (s, scheduleId, itemId) => `/students/${s._id}/advising-schedule/${scheduleId}/courses/${itemId}`;
const PROFILE = (s) => `/students/${s._id}/advising-profile?termId=${T._id}`;
const PREFS = (s) => `/students/${s._id}/scheduling-preferences`;
const BADID = 'not-an-id';
const ghostId = () => String(new mongoose.Types.ObjectId());

async function makeTerm(season, year, over = {}) {
  const { insertedId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`,
    season,
    name: `${season[0].toUpperCase()}${season.slice(1)} ${year}/${year + 1}`,
    termStart: new Date(now - 10 * DAY),
    teachingStart: new Date(now - 5 * DAY),
    teachingEnd: new Date(now + 50 * DAY),
    termEnd: new Date(now + 60 * DAY),
    advisingDeadline: new Date(now + 30 * DAY),
    swapDeadline: new Date(now + 30 * DAY),
    timezone: 'Africa/Cairo',
    isCurrent: false,
    ...over,
  });
  created.terms.push(insertedId);
  return AcademicTerm.findById(insertedId);
}

async function makeCourse(key, prefix, {
  creditHours = 4, semester = 5, courseType = 'core', isBachelorProject = false, seasons = ['winter', 'spring'],
  isArchived = false, prerequisites = [],
} = {}) {
  const doc = await Course.create({
    code: `${prefix} ${NUM()}`,
    name: `QA ${key} ${RUN}`,
    creditHours,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    courseType,
    placements: [{ major: 'CS', semester }],
    offeringSeasons: seasons,
    isBachelorProject,
    isArchived,
    prerequisites,
  });
  created.courses.push(doc._id);
  return doc;
}

async function publish(term, course, { groups = [{ major: 'CS', semester: 5 }], status = E.PUBLICATION_STATUS.PUBLISHED } = {}) {
  const doc = await CourseOffering.create({
    term: term._id, course: course._id, courseCode: course.code, status, eligibleGroups: groups,
  });
  created.offerings.push(doc._id);
  return doc;
}

/** A published, eligible optional course for a semester-5 CS student in term T. */
async function optional(hours = 4, over = {}) {
  const course = await makeCourse(`opt${hours}`, 'CSEN', { creditHours: hours, ...over });
  await publish(T, course);
  return course;
}

let seq = 0;
async function makeStudent(over = {}) {
  seq += 1;
  const doc = await Student.create({
    fullName: `QA Student ${RUN} ${seq}`,
    email: `qa${RUN}${seq}@student.guc.edu.eg`,
    passwordHash: 'test-only-hash',
    studentId: `97-${NUM()}`,
    studentType: E.STUDENT_TYPES.ADVISING,
    major: 'CS',
    currentSemester: 5,
    gpa: 2.0,
    completedCreditHours: 60,
    academicStanding: 'good',
    workflow: { term: T._id },
    ...over,
  });
  created.users.push(doc._id);
  return doc;
}

async function makeStaff(role, isMember = false) {
  seq += 1;
  const doc = await Staff.create({
    fullName: `QA ${role} ${RUN} ${seq}`,
    email: `qa${RUN}${seq}@guc.edu.eg`,
    passwordHash: 'test-only-hash',
    role,
    advising: { isMember },
  });
  created.users.push(doc._id);
  return doc;
}

async function attempt(student, course, result, over = {}) {
  const doc = await CourseAttempt.create({
    student: student._id, course: course._id, courseCode: course.code, courseName: course.name,
    creditHours: course.creditHours, academicYear: over.academicYear || '2024/2025', season: over.season || 'winter',
    attemptType: over.attemptType || E.ATTEMPT_TYPES.REGULAR, result,
    grade: result === 'passed' ? { numeric: 2.0, letter: 'B' } : { numeric: 5.0, letter: result === 'unattended' ? 'U' : 'F' },
  });
  created.attempts.push(doc._id);
  return doc;
}

const makeSchedule = (student, term, state, extra = {}) => Schedule.create({
  student: student._id, studentId: student.studentId, term: term._id, kind: E.SCHEDULE_KINDS.ADVISING, state, items: [], ...extra,
});

/** Opens a draft through the real endpoint (so allowance and activity log are stored like in production). */
async function newDraft(over = {}) {
  const s = await makeStudent(over);
  const res = await post(advisor, DRAFTS(s));
  assert.equal(res.status, 201, res.body?.message);
  return { s, draftId: res.body.schedule._id };
}

async function seedItem(draftId, course, over = {}) {
  // optional() already publishes the course in T; reuse that offering (one offering per course per term).
  const offering = await CourseOffering.findOne({ term: T._id, course: course._id }) ?? await publish(T, course);
  await Schedule.updateOne({ _id: draftId }, { $push: { items: {
    course: course._id, courseCode: course.code, creditHours: course.creditHours, offering: offering._id,
    source: over.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: Boolean(over.isMandatory),
    state: over.state || E.SCHEDULE_ITEM_STATES.ACTIVE,
  } } });
  const doc = await Schedule.findById(draftId).lean();
  return doc.items[doc.items.length - 1];
}

const add = (user, s, draftId, course) => post(user, ADD(s), { scheduleId: String(draftId), courseId: String(course._id) });
const dbDraft = (draftId) => Schedule.findById(draftId).lean();
const createdLogs = (draftId) => ScheduleActivity.countDocuments({ schedule: draftId, action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED });

describe('API', () => {
  before(async () => {
    await connectDb();
    const dbName = mongoose.connection.name;
    if (!dbName.startsWith('usms_')) {
      await disconnectDb();
      throw new Error(`Refusing to write test fixtures to "${dbName}": use your own usms_<name> database.`);
    }
    await startTestServer(app);
    await Schedule.syncIndexes();

    const year = 2100 + Math.floor(Math.random() * 800);
    T = await makeTerm('winter', year);
    closedTerm = await makeTerm('spring', year, { advisingDeadline: new Date(now - DAY) });
    endedTerm = await makeTerm('summer', year, {
      termStart: new Date(now - 100 * DAY), teachingStart: new Date(now - 95 * DAY), teachingEnd: new Date(now - 40 * DAY),
      termEnd: new Date(now - 30 * DAY), advisingDeadline: new Date(now - 90 * DAY), swapDeadline: new Date(now - 90 * DAY),
    });

    advisor = await makeStaff(E.ROLES.ADVISOR, true);
    outsider = await makeStaff(E.ROLES.ADVISOR, false);
    coordinator = await makeStaff(E.ROLES.COORDINATOR);
    admin = await makeStaff(E.ROLES.ADMINISTRATOR);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name.startsWith('usms_')) {
      const users = created.users;
      await ScheduleActivity.deleteMany({ student: { $in: users } }).setOptions({ allowMutation: true });
      await Schedule.deleteMany({ student: { $in: users } });
      await SchedulingPreference.deleteMany({ student: { $in: users } });
      await CourseAttempt.deleteMany({ _id: { $in: created.attempts } });
      await CourseOffering.deleteMany({ _id: { $in: created.offerings } });
      await Course.deleteMany({ _id: { $in: created.courses } });
      await Staff.deleteMany({ _id: { $in: users } });
      await Student.deleteMany({ _id: { $in: users } });
      await AcademicTerm.deleteMany({ _id: { $in: created.terms } });
    }
    await stopTestServer();
    await disconnectDb();
  });

  /* ---------------------------------------------------------------- */
  describe('Req 62: create an open draft', () => {
    test('access: anonymous 401; student, administrator and removed advisor 403', async () => {
      const s = await makeStudent();
      assert.equal((await post(null, DRAFTS(s))).status, 401);
      assert.equal((await post(s, DRAFTS(s))).status, 403);
      assert.equal((await post(admin, DRAFTS(s))).status, 403);
      assert.equal((await post(outsider, DRAFTS(s))).status, 403);
      assert.equal(await Schedule.countDocuments({ student: s._id }), 0, 'a refused request must not create anything');
    });

    test('validation: bad id 400, unknown student 404, normal student 403', async () => {
      const normal = await makeStudent({ studentType: E.STUDENT_TYPES.NORMAL, advisingReasons: [] });
      assert.equal((await post(advisor, `/schedule/${BADID}/drafts`)).status, 400);
      assert.equal((await post(advisor, `/schedule/${ghostId()}/drafts`)).status, 404);
      const refused = await post(advisor, DRAFTS(normal));
      assert.equal(refused.status, 403);
      assert.match(refused.body.message, /only be created for advising students/);
      assert.equal(await Schedule.countDocuments({ student: normal._id }), 0);
    });

    test('first call creates an empty draft: 201, state draft, revision 1, allowance stored, creation logged once', async () => {
      const s = await makeStudent();
      const res = await post(advisor, DRAFTS(s));
      assert.equal(res.status, 201, res.body?.message);
      assert.equal(res.body.created, true);
      assert.equal(res.body.schedule.state, E.SCHEDULE_STATES.DRAFT);
      assert.equal(res.body.schedule.kind, E.SCHEDULE_KINDS.ADVISING);
      assert.equal(res.body.schedule.revision, 1);
      assert.equal(String(res.body.schedule.student), String(s._id));
      assert.equal(String(res.body.schedule.term), String(T._id));
      const stored = await dbDraft(res.body.schedule._id);
      assert.equal(stored.items.length, 0);
      assert.equal(stored.credit.standardAllowance, 30, 'semester 5, good standing');
      assert.equal(stored.credit.approvedExtraHours, 0);
      assert.equal(await createdLogs(stored._id), 1);
      const profile = await get(advisor, PROFILE(s));
      assert.equal(profile.body.scheduleStatus.status, 'draft', 'workflow status follows the new draft');
    });

    test('a probation student gets the reduced allowance (30 - 25% rounded up = 23)', async () => {
      const s = await makeStudent({ gpa: 4.0 });
      const res = await post(advisor, DRAFTS(s));
      assert.equal(res.status, 201);
      assert.equal((await dbDraft(res.body.schedule._id)).credit.standardAllowance, 23);
    });

    test('calling again returns the same draft (200, created false) and does not log creation twice', async () => {
      const { s, draftId } = await newDraft();
      for (let i = 0; i < 3; i += 1) {
        const again = await post(advisor, DRAFTS(s));
        assert.equal(again.status, 200);
        assert.equal(again.body.created, false);
        assert.equal(again.body.schedule._id, draftId);
      }
      assert.equal(await Schedule.countDocuments({ student: s._id, kind: 'advising', state: 'draft' }), 1);
      assert.equal(await createdLogs(draftId), 1);
    });

    test('two simultaneous requests still produce exactly one draft', async () => {
      const s = await makeStudent();
      const results = await Promise.all([post(advisor, DRAFTS(s)), post(coordinator, DRAFTS(s))]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 201], JSON.stringify(results.map((r) => r.body)));
      assert.equal(results[0].body.schedule._id, results[1].body.schedule._id);
      assert.equal(await Schedule.countDocuments({ student: s._id, kind: 'advising', state: 'draft' }), 1);
    });

    test('a Coordinator can create a draft and an Advisor can resume it', async () => {
      const s = await makeStudent();
      const made = await post(coordinator, DRAFTS(s));
      assert.equal(made.status, 201);
      const resumed = await post(advisor, DRAFTS(s));
      assert.equal(resumed.status, 200);
      assert.equal(resumed.body.schedule._id, made.body.schedule._id);
    });

    test('an inactive student cannot get a draft (409) and nothing is created', async () => {
      const s = await makeStudent({ enrollmentStatus: E.ENROLLMENT_STATUS.INACTIVE });
      const res = await post(advisor, DRAFTS(s));
      assert.equal(res.status, 409);
      assert.match(res.body.message, /not actively enrolled/);
      assert.equal(await Schedule.countDocuments({ student: s._id }), 0);
    });

    test('after the advising deadline a NEW draft is refused (403) but an existing draft can still be opened', async () => {
      const fresh = await makeStudent({ workflow: { term: closedTerm._id } });
      const refused = await post(advisor, DRAFTS(fresh));
      assert.equal(refused.status, 403);
      assert.match(refused.body.message, /advising deadline/);
      assert.equal(await Schedule.countDocuments({ student: fresh._id }), 0);

      const withDraft = await makeStudent({ workflow: { term: closedTerm._id } });
      const existing = await makeSchedule(withDraft, closedTerm, E.SCHEDULE_STATES.DRAFT);
      const resumed = await post(advisor, DRAFTS(withDraft));
      assert.equal(resumed.status, 200);
      assert.equal(resumed.body.created, false);
      assert.equal(resumed.body.schedule._id, String(existing._id));
    });

    test('an ended term is 409 and a missing term record is 404', async () => {
      const ended = await makeStudent({ workflow: { term: endedTerm._id } });
      const endedRes = await post(advisor, DRAFTS(ended));
      assert.equal(endedRes.status, 409);
      assert.match(endedRes.body.message, /already ended/);

      const orphan = await makeStudent({ workflow: { term: new mongoose.Types.ObjectId() } });
      const orphanRes = await post(advisor, DRAFTS(orphan));
      assert.equal(orphanRes.status, 404);
      assert.match(orphanRes.body.message, /scheduling term was not found/);
    });

    test('a ready-for-review or processed schedule needs an explicit reopen: 409 and no second schedule', async () => {
      for (const state of [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED]) {
        const s = await makeStudent();
        await makeSchedule(s, T, state);
        const res = await post(advisor, DRAFTS(s));
        assert.equal(res.status, 409, state);
        assert.match(res.body.message, /explicit reopen/);
        assert.equal(await Schedule.countDocuments({ student: s._id }), 1, state);
      }
    });

    describe('scheduling preferences (optional input)', () => {
      test('access: anonymous 401, student 403, bad id 400, unknown 404, normal student 403', async () => {
        const s = await makeStudent();
        const normal = await makeStudent({ studentType: E.STUDENT_TYPES.NORMAL, advisingReasons: [] });
        assert.equal((await get(null, PREFS(s))).status, 401);
        assert.equal((await get(s, PREFS(s))).status, 403);
        assert.equal((await get(advisor, `/students/${BADID}/scheduling-preferences`)).status, 400);
        assert.equal((await get(advisor, `/students/${ghostId()}/scheduling-preferences`)).status, 404);
        assert.equal((await get(advisor, PREFS(normal))).status, 403);
      });

      test('no preferences: the endpoint returns an empty list and the draft is still created', async () => {
        const s = await makeStudent();
        const prefs = await get(advisor, PREFS(s));
        assert.equal(prefs.status, 200);
        assert.deepEqual(prefs.body.items, []);
        assert.equal(prefs.body.updatedAt, null);
        assert.equal((await post(advisor, DRAFTS(s))).status, 201, 'preferences are optional');
      });

      test('submitted preferences come back in priority order for the draft term, and creating the draft leaves them untouched', async () => {
        const s = await makeStudent();
        await SchedulingPreference.create({
          student: s._id, term: T._id, note: 'Prefer mornings',
          items: [
            { kind: 'preferred_day', priority: 2, day: 'SUN' },
            { kind: 'avoided_day', priority: 1, day: 'THU', note: 'Commute' },
          ],
        });
        const before = await get(coordinator, PREFS(s));
        assert.equal(before.status, 200);
        assert.equal(before.body.term.id, String(T._id));
        assert.deepEqual(before.body.items.map((i) => [i.priority, i.kind, i.day]), [[1, 'avoided_day', 'THU'], [2, 'preferred_day', 'SUN']]);
        assert.equal(before.body.note, 'Prefer mornings');

        const draft = await post(advisor, DRAFTS(s));
        assert.equal(draft.status, 201);
        assert.equal(String(draft.body.schedule.term), before.body.term.id, 'preferences and draft use the same term');
        const after = await get(advisor, PREFS(s));
        assert.deepEqual(after.body.items.map((i) => i.priority), [1, 2]);
        assert.equal(await SchedulingPreference.countDocuments({ student: s._id }), 1);
      });

      test('preferences submitted for another term are never shown', async () => {
        const s = await makeStudent();
        await SchedulingPreference.create({ student: s._id, term: closedTerm._id, items: [{ kind: 'day_off', priority: 1, day: 'SAT' }] });
        const prefs = await get(advisor, PREFS(s));
        assert.equal(prefs.status, 200);
        assert.deepEqual(prefs.body.items, []);
      });
    });
  });

  /* ---------------------------------------------------------------- */
  describe('Req 70: eligible courses', () => {
    let s; let draftId; let normalStudent;
    const codes = {};
    const eligibleCodes = async (student = s, id = draftId) => {
      const res = await get(advisor, ELIGIBLE(student, id));
      assert.equal(res.status, 200, res.body?.message);
      return res.body.courses.map((c) => c.code);
    };

    before(async () => {
      ({ s, draftId } = await newDraft());
      normalStudent = await makeStudent({ studentType: E.STUDENT_TYPES.NORMAL, advisingReasons: [] });
      const make = async (key, courseOpts = {}, offerOpts) => {
        const c = await makeCourse(key, 'CSEN', courseOpts);
        if (offerOpts !== null) await publish(T, c, offerOpts);
        codes[key] = c.code;
        return c;
      };
      await make('ok');
      const passedC = await make('passed'); await attempt(s, passedC, 'passed');
      const ongoing = await make('ongoing'); await attempt(s, ongoing, 'in_progress');
      const failedC = await make('failed'); await attempt(s, failedC, 'failed');
      const unattendedC = await make('unattended'); await attempt(s, unattendedC, 'unattended');
      const recovered = await make('recovered');
      await attempt(s, recovered, 'failed', { academicYear: '2023/2024' });
      await attempt(s, recovered, 'passed', { academicYear: '2024/2025' });
      await make('prereqOk', { prerequisites: [passedC._id] });
      const untaken = await make('untaken', {}, null); // only a prerequisite: not offered, so not itself eligible
      await make('prereqMissing', { prerequisites: [untaken._id] });
      await make('prereqFailed', { prerequisites: [failedC._id] });
      await make('prereqOngoing', { prerequisites: [ongoing._id] });
      await make('springOnly', { seasons: ['spring'] });
      await make('future', { semester: 7 });
      await make('otherSemesterGroup', {}, { groups: [{ major: 'CS', semester: 4 }] });
      await make('unpublished', {}, { status: E.PUBLICATION_STATUS.DRAFT });
      await make('archived', { isArchived: true });
      await make('noOffering', {}, null);
      const otherTerm = await makeCourse('otherTerm', 'CSEN'); codes.otherTerm = otherTerm.code;
      await publish(closedTerm, otherTerm);
      await make('project', { isBachelorProject: true });
      await make('dmetOnly', {}, { groups: [{ major: 'DMET', semester: 5 }] });
      await make('allGroup', {}, { groups: [{ major: 'ALL', semester: 5 }] });
      const inDraft = await makeCourse('inDraft', 'CSEN'); codes.inDraft = inDraft.code;
      await seedItem(draftId, inDraft);
      const revoked = await makeCourse('revoked', 'CSEN'); codes.revoked = revoked.code;
      await seedItem(draftId, revoked, { state: E.SCHEDULE_ITEM_STATES.REVOKED });
    });

    test('lists exactly the eligible courses, sorted by code', async () => {
      const got = await eligibleCodes();
      const expected = ['ok', 'prereqOk', 'allGroup', 'revoked'].map((k) => codes[k]).sort();
      assert.deepEqual(got, expected);
      assert.deepEqual(got, [...got].sort());
    });

    test('hides every kind of ineligible course (each one checked on its own)', async () => {
      const got = new Set(await eligibleCodes());
      const hidden = {
        passed: 'completed', ongoing: 'in progress', failed: 'failed (mandatory)', unattended: 'unattended (mandatory)',
        recovered: 'failed then passed', prereqMissing: 'prerequisite never taken', prereqFailed: 'prerequisite failed',
        prereqOngoing: 'prerequisite in progress', springOnly: 'not offered in winter', future: 'placed in a later semester',
        otherSemesterGroup: 'offering group is another semester', unpublished: 'offering not published',
        archived: 'archived course', noOffering: 'no offering this term', otherTerm: 'offered only in another term',
        project: 'bachelor project', dmetOnly: 'offered to DMET only', inDraft: 'already in the draft',
      };
      for (const [key, why] of Object.entries(hidden)) assert.equal(got.has(codes[key]), false, `${key} (${why}) must be hidden`);
    });

    test('response shape: term info and per-course fields, prerequisites listed', async () => {
      const res = await get(coordinator, ELIGIBLE(s, draftId));
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.term, { id: String(T._id), name: T.name, season: 'winter' });
      const withPrereq = res.body.courses.find((c) => c.code === codes.prereqOk);
      assert.deepEqual(Object.keys(withPrereq).sort(), [
        'code', 'courseType', 'creditHours', 'id', 'name', 'prerequisites', 'recommendedSemester',
      ]);
      assert.equal(withPrereq.prerequisites.length, 1);
      assert.equal(withPrereq.prerequisites[0].code, codes.passed);
      assert.equal(res.body.courses.find((c) => c.code === codes.ok).prerequisites.length, 0);
    });

    test('access: anonymous 401, student 403, administrator 403', async () => {
      assert.equal((await get(null, ELIGIBLE(s, draftId))).status, 401);
      assert.equal((await get(s, ELIGIBLE(s, draftId))).status, 403);
      assert.equal((await get(admin, ELIGIBLE(s, draftId))).status, 403);
    });

    test('validation: bad ids 400, unknown student 404, normal student 403, unknown or foreign schedule 404', async () => {
      assert.equal((await get(advisor, `/schedule/${BADID}/${draftId}/eligible-courses`)).status, 400);
      assert.equal((await get(advisor, `/schedule/${s._id}/${BADID}/eligible-courses`)).status, 400);
      assert.equal((await get(advisor, `/schedule/${ghostId()}/${draftId}/eligible-courses`)).status, 404);
      assert.equal((await get(advisor, ELIGIBLE(normalStudent, draftId))).status, 403);
      assert.equal((await get(advisor, ELIGIBLE(s, ghostId()))).status, 404);
      const other = await newDraft();
      assert.equal((await get(advisor, ELIGIBLE(s, other.draftId))).status, 404, 'a schedule of another student');
    });

    test('only a draft can be browsed: processed and ready-for-review schedules are 409', async () => {
      for (const state of [E.SCHEDULE_STATES.PROCESSED, E.SCHEDULE_STATES.READY_FOR_REVIEW]) {
        const other = await makeStudent();
        const schedule = await makeSchedule(other, T, state);
        const res = await get(advisor, ELIGIBLE(other, schedule._id));
        assert.equal(res.status, 409, state);
        assert.match(res.body.message, /while building an advising draft/);
      }
    });

    test('an Advisor removed from the advising system cannot browse eligible courses (403)', async () => {
      const res = await get(outsider, ELIGIBLE(s, draftId));
      assert.equal(res.status, 403);
      assert.match(res.body.message, /Advisors in the advising system/);
    });
  });

  /* ---------------------------------------------------------------- */
  describe('Req 71: add an eligible non-mandatory course', () => {
    test('access: anonymous 401; student, administrator and removed advisor 403; nothing is added', async () => {
      const { s, draftId } = await newDraft();
      const c = await optional(4);
      assert.equal((await add(null, s, draftId, c)).status, 401);
      assert.equal((await add(s, s, draftId, c)).status, 403);
      assert.equal((await add(admin, s, draftId, c)).status, 403);
      assert.equal((await add(outsider, s, draftId, c)).status, 403);
      assert.equal((await dbDraft(draftId)).items.length, 0);
    });

    test('validation: bad ids and missing or malformed course id are 400, a schedule of another student is 404', async () => {
      const { s, draftId } = await newDraft();
      const other = await newDraft();
      const c = await optional(4);
      assert.equal((await post(advisor, `/students/${BADID}/advising-schedule/courses`, { scheduleId: String(draftId), courseId: String(c._id) })).status, 400);
      assert.equal((await post(advisor, ADD(s), { scheduleId: BADID, courseId: String(c._id) })).status, 400);
      assert.equal((await post(advisor, ADD(s), { scheduleId: String(draftId) })).status, 400);
      assert.equal((await post(advisor, ADD(s), { scheduleId: String(draftId), courseId: BADID })).status, 400);
      assert.equal((await post(advisor, ADD(s), { scheduleId: String(draftId), courseId: '' })).status, 400);
      assert.equal((await post(advisor, ADD(s), { scheduleId: String(other.draftId), courseId: String(c._id) })).status, 404);
      assert.equal((await post(advisor, ADD(s), { scheduleId: ghostId(), courseId: String(c._id) })).status, 404);
      assert.equal((await dbDraft(draftId)).items.length, 0);
    });

    test('adding saves a non-mandatory eligible item and the totals are updated', async () => {
      const { s, draftId } = await newDraft();
      const c = await optional(6);
      const res = await add(advisor, s, draftId, c);
      assert.equal(res.status, 200, res.body?.message);
      assert.equal(res.body.added.length, 1);
      assert.equal(res.body.schedule.items.length, 1);
      const item = res.body.schedule.items[0];
      assert.equal(item.courseCode, c.code);
      assert.equal(item.creditHours, 6);
      assert.equal(item.source, E.SCHEDULE_ITEM_SOURCES.ELIGIBLE);
      assert.equal(item.isMandatory, false);
      assert.equal(item.state, E.SCHEDULE_ITEM_STATES.ACTIVE);
      assert.equal(res.body.schedule.credit.selectedHours, 6);
      assert.equal(res.body.schedule.credit.remainingHours, 24);
      const stored = await dbDraft(draftId);
      assert.equal(stored.items.length, 1);
      assert.equal(String(stored.items[0].course), String(c._id));
      assert.equal(stored.state, 'draft');
      assert.equal(stored.revision, 1, 'editing a draft never bumps the version');
    });

    test('the added course disappears from the eligible list', async () => {
      const { s, draftId } = await newDraft();
      const c = await optional(4);
      assert.ok((await get(advisor, ELIGIBLE(s, draftId))).body.courses.some((x) => x.code === c.code));
      await add(advisor, s, draftId, c);
      assert.equal((await get(advisor, ELIGIBLE(s, draftId))).body.courses.some((x) => x.code === c.code), false);
    });

    test('a Coordinator can add to a draft the Advisor opened', async () => {
      const { s, draftId } = await newDraft();
      assert.equal((await add(coordinator, s, draftId, await optional(4))).status, 200);
    });

    test('the same course twice is 409 and nothing is duplicated', async () => {
      const { s, draftId } = await newDraft();
      const c = await optional(4);
      assert.equal((await add(advisor, s, draftId, c)).status, 200);
      const again = await add(advisor, s, draftId, c);
      assert.equal(again.status, 409);
      assert.match(again.body.message, /no longer eligible/);
      assert.equal((await dbDraft(draftId)).items.length, 1);
    });

    test('an ineligible, unknown, unoffered or out-of-season course is 409', async () => {
      const { s, draftId } = await newDraft();
      const done = await optional(4); await attempt(s, done, 'passed');
      const noOffering = await makeCourse('nooffer', 'CSEN');
      const wrongSeason = await optional(4, { seasons: ['spring'] });
      const unpublished = await makeCourse('unpub', 'CSEN'); await publish(T, unpublished, { status: E.PUBLICATION_STATUS.DRAFT });
      const prereq = await makeCourse('pre', 'CSEN');
      const locked = await optional(4, { prerequisites: [prereq._id] });
      for (const course of [done, noOffering, wrongSeason, unpublished, locked]) {
        const res = await add(advisor, s, draftId, course);
        assert.equal(res.status, 409, course.code);
        assert.match(res.body.message, /no longer eligible/);
      }
      const unknown = await post(advisor, ADD(s), { scheduleId: String(draftId), courseId: ghostId() });
      assert.equal(unknown.status, 409);
      assert.equal((await dbDraft(draftId)).items.length, 0);
    });

    test('offered mandatory courses must be added first; a mandatory course that is NOT offered does not block', async () => {
      const blocked = await newDraft();
      const mandatory = await makeCourse('mand', 'CSEN'); await publish(T, mandatory);
      await attempt(blocked.s, mandatory, 'failed');
      const c = await optional(4);
      const refused = await add(advisor, blocked.s, blocked.draftId, c);
      assert.equal(refused.status, 409);
      assert.match(refused.body.message, /mandatory courses first/);
      assert.match(refused.body.message, new RegExp(mandatory.code));
      assert.equal((await dbDraft(blocked.draftId)).items.length, 0);

      const free = await newDraft();
      const notOffered = await makeCourse('mandno', 'CSEN'); // failed but no offering in term T
      await attempt(free.s, notOffered, 'failed');
      assert.equal((await add(advisor, free.s, free.draftId, c)).status, 200);
    });

    test('hour limit: exactly the allowance is accepted, one more course is refused with the totals', async () => {
      const { s, draftId } = await newDraft();
      for (const hours of [12, 12, 6]) assert.equal((await add(advisor, s, draftId, await optional(hours))).status, 200);
      assert.equal((await dbDraft(draftId)).items.length, 3);
      const over = await add(advisor, s, draftId, await optional(2));
      assert.equal(over.status, 409);
      assert.match(over.body.message, /32 of 30 allowed hours/);
      assert.match(over.body.message, /Request approved extra hours first/);
      assert.equal((await dbDraft(draftId)).items.length, 3);
    });

    test('approved extra hours raise the limit by exactly that amount', async () => {
      const { s, draftId } = await newDraft();
      await add(advisor, s, draftId, await optional(12));
      await add(advisor, s, draftId, await optional(12));
      await add(advisor, s, draftId, await optional(6));
      await Schedule.updateOne({ _id: draftId }, { $set: { 'credit.approvedExtraHours': 4 } });
      const ok = await add(advisor, s, draftId, await optional(4));
      assert.equal(ok.status, 200, ok.body?.message);
      assert.equal(ok.body.schedule.credit.allowedHours, 34);
      assert.equal(ok.body.schedule.credit.selectedHours, 34);
      assert.equal(ok.body.schedule.credit.remainingHours, 0);
      assert.equal((await add(advisor, s, draftId, await optional(1))).status, 409);
    });

    test('probation: the limit is 23, approved extra hours are ignored, and the message says why', async () => {
      const { s, draftId } = await newDraft({ gpa: 4.0 });
      assert.equal((await add(advisor, s, draftId, await optional(12))).status, 200);
      await Schedule.updateOne({ _id: draftId }, { $set: { 'credit.approvedExtraHours': 6 } });
      const over = await add(advisor, s, draftId, await optional(12));
      assert.equal(over.status, 409);
      assert.match(over.body.message, /24 of 23 allowed hours/);
      assert.match(over.body.message, /Probation students cannot receive extra hours/);
    });

    test('a processed or ready-for-review schedule cannot be edited; an older schedule id is no longer current', async () => {
      const c = await optional(4);
      const processed = await makeStudent();
      const processedSchedule = await makeSchedule(processed, T, E.SCHEDULE_STATES.PROCESSED);
      const p = await add(advisor, processed, processedSchedule._id, c);
      assert.equal(p.status, 409);
      assert.match(p.body.message, /has been processed/);

      const ready = await makeStudent();
      const readySchedule = await makeSchedule(ready, T, E.SCHEDULE_STATES.READY_FOR_REVIEW);
      const r = await add(advisor, ready, readySchedule._id, c);
      assert.equal(r.status, 409);
      assert.match(r.body.message, /ready for student review/);

      const stale = await makeStudent();
      const old = await makeSchedule(stale, T, E.SCHEDULE_STATES.PROCESSED, { revision: 1 });
      await makeSchedule(stale, T, E.SCHEDULE_STATES.DRAFT, { revision: 2 });
      const s2 = await add(advisor, stale, old._id, c);
      assert.equal(s2.status, 409);
      assert.match(s2.body.message, /no longer the current draft/);
    });

    test('after the advising deadline, in an ended term, or for an inactive student: no adding', async () => {
      const c = await optional(4);
      const late = await makeStudent({ workflow: { term: closedTerm._id } });
      const lateDraft = await makeSchedule(late, closedTerm, E.SCHEDULE_STATES.DRAFT);
      const lateRes = await add(advisor, late, lateDraft._id, c);
      assert.equal(lateRes.status, 403);
      assert.match(lateRes.body.message, /advising deadline/);

      const ended = await makeStudent({ workflow: { term: endedTerm._id } });
      const endedDraft = await makeSchedule(ended, endedTerm, E.SCHEDULE_STATES.DRAFT);
      const endedRes = await add(advisor, ended, endedDraft._id, c);
      assert.equal(endedRes.status, 409);
      assert.match(endedRes.body.message, /already ended/);

      const inactive = await makeStudent({ enrollmentStatus: E.ENROLLMENT_STATUS.INACTIVE });
      const inactiveDraft = await makeSchedule(inactive, T, E.SCHEDULE_STATES.DRAFT);
      const inactiveRes = await add(advisor, inactive, inactiveDraft._id, c);
      assert.equal(inactiveRes.status, 409);
      assert.match(inactiveRes.body.message, /not actively enrolled/);
      for (const id of [lateDraft._id, endedDraft._id, inactiveDraft._id]) assert.equal((await dbDraft(id)).items.length, 0);
    });

    test('two staff members adding at the same moment: nothing is lost or duplicated, the loser gets 409', async () => {
      const { s, draftId } = await newDraft();
      const [a, b] = [await optional(4), await optional(4)];
      const results = await Promise.all([add(advisor, s, draftId, a), add(coordinator, s, draftId, b)]);
      const statuses = results.map((r) => r.status);
      assert.ok(statuses.every((x) => x === 200 || x === 409), statuses.join());
      assert.ok(statuses.includes(200));
      assert.equal((await dbDraft(draftId)).items.length, statuses.filter((x) => x === 200).length);
    });

    test('adding refreshes the allowance snapshot when the student standing changed since the draft opened', async () => {
      const { s, draftId } = await newDraft();
      assert.equal((await dbDraft(draftId)).credit.standardAllowance, 30);
      await Student.updateOne({ _id: s._id }, { $set: { gpa: 4.0 } });
      const res = await add(advisor, s, draftId, await optional(4));
      assert.equal(res.status, 200);
      assert.equal(res.body.schedule.credit.standardAllowance, 23);
      assert.equal((await dbDraft(draftId)).credit.standardAllowance, 23);
    });
  });

  /* ---------------------------------------------------------------- */
  describe('Req 72: remove a non-mandatory course', () => {
    test('access: anonymous 401; student, administrator and removed advisor 403; the course stays', async () => {
      const { s, draftId } = await newDraft();
      const item = await seedItem(draftId, await optional(4));
      assert.equal((await del(null, REMOVE(s, draftId, item._id))).status, 401);
      assert.equal((await del(s, REMOVE(s, draftId, item._id))).status, 403);
      assert.equal((await del(admin, REMOVE(s, draftId, item._id))).status, 403);
      assert.equal((await del(outsider, REMOVE(s, draftId, item._id))).status, 403);
      assert.equal((await dbDraft(draftId)).items.length, 1);
    });

    test('validation: bad ids 400, unknown schedule 404, unknown item 404, an item of another draft 404', async () => {
      const { s, draftId } = await newDraft();
      const other = await newDraft();
      const foreign = await seedItem(other.draftId, await optional(4));
      assert.equal((await del(advisor, `/students/${BADID}/advising-schedule/${draftId}/courses/${ghostId()}`)).status, 400);
      assert.equal((await del(advisor, REMOVE(s, BADID, ghostId()))).status, 400);
      assert.equal((await del(advisor, REMOVE(s, draftId, BADID))).status, 400);
      assert.equal((await del(advisor, REMOVE(s, ghostId(), ghostId()))).status, 404);
      assert.equal((await del(advisor, REMOVE(s, draftId, ghostId()))).status, 404);
      assert.equal((await del(advisor, REMOVE(s, draftId, foreign._id))).status, 404);
      assert.equal((await dbDraft(other.draftId)).items.length, 1, 'the other student\'s course is untouched');
    });

    test('removing saves the change, updates the totals, keeps other courses and the course becomes eligible again', async () => {
      const { s, draftId } = await newDraft();
      const first = await optional(6); const second = await optional(4);
      const addedFirst = (await add(advisor, s, draftId, first)).body.schedule.items[0];
      await add(advisor, s, draftId, second);
      const res = await del(advisor, REMOVE(s, draftId, addedFirst.id));
      assert.equal(res.status, 200, res.body?.message);
      assert.equal(res.body.removed, first.code);
      assert.deepEqual(res.body.schedule.items.map((i) => i.courseCode), [second.code]);
      assert.equal(res.body.schedule.credit.selectedHours, 4);
      assert.equal(res.body.schedule.credit.remainingHours, 26);
      const stored = await dbDraft(draftId);
      assert.deepEqual(stored.items.map((i) => i.courseCode), [second.code]);
      assert.equal(stored.revision, 1);
      assert.ok((await get(advisor, ELIGIBLE(s, draftId))).body.courses.some((c) => c.code === first.code));
      const again = await del(advisor, REMOVE(s, draftId, addedFirst.id));
      assert.equal(again.status, 404, 'removing the same item twice');
    });

    test('a Coordinator can remove, and removing the last course leaves an empty draft that still exists', async () => {
      const { s, draftId } = await newDraft();
      const item = (await add(advisor, s, draftId, await optional(4))).body.schedule.items[0];
      const res = await del(coordinator, REMOVE(s, draftId, item.id));
      assert.equal(res.status, 200);
      assert.equal(res.body.schedule.items.length, 0);
      assert.equal(res.body.schedule.credit.selectedHours, 0);
      assert.equal((await dbDraft(draftId)).state, 'draft');
      assert.equal((await post(advisor, DRAFTS(s))).body.schedule._id, draftId);
    });

    test('mandatory and bachelor-project courses cannot be removed here (409) and stay in the draft', async () => {
      const { s, draftId } = await newDraft();
      const mandatory = await seedItem(draftId, await makeCourse('mi', 'CSEN'), { source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true });
      const project = await seedItem(draftId, await makeCourse('pi', 'CSEN', { isBachelorProject: true }), { source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT });
      for (const item of [mandatory, project]) {
        const res = await del(advisor, REMOVE(s, draftId, item._id));
        assert.equal(res.status, 409);
        assert.match(res.body.message, /Only non-mandatory eligible courses/);
      }
      assert.equal((await dbDraft(draftId)).items.length, 2);
    });

    test('a processed or ready-for-review schedule cannot be changed', async () => {
      for (const state of [E.SCHEDULE_STATES.PROCESSED, E.SCHEDULE_STATES.READY_FOR_REVIEW]) {
        const s = await makeStudent();
        const schedule = await makeSchedule(s, T, state);
        const item = await seedItem(schedule._id, await optional(4));
        const res = await del(advisor, REMOVE(s, schedule._id, item._id));
        assert.equal(res.status, 409, state);
        assert.equal((await dbDraft(schedule._id)).items.length, 1, state);
      }
    });

    test('after the advising deadline nothing can be removed', async () => {
      const s = await makeStudent({ workflow: { term: closedTerm._id } });
      const schedule = await makeSchedule(s, closedTerm, E.SCHEDULE_STATES.DRAFT);
      const item = await seedItem(schedule._id, await optional(4));
      const res = await del(advisor, REMOVE(s, schedule._id, item._id));
      assert.equal(res.status, 403);
      assert.match(res.body.message, /advising deadline/);
      assert.equal((await dbDraft(schedule._id)).items.length, 1);
    });
  });

  /* ---------------------------------------------------------------- */
  describe('Req 73: credit hours while building', () => {
    const summaryOf = async (s) => (await get(advisor, PROFILE(s))).body.scheduleStatus.schedule.credit;

    test('empty draft: nothing selected, the whole allowance remaining (profile endpoint)', async () => {
      const { s } = await newDraft();
      const credit = await summaryOf(s);
      assert.equal(credit.standardAllowance, 30);
      assert.equal(credit.allowedHours, 30);
      assert.equal(credit.selectedHours, 0);
      assert.equal(credit.remainingHours, 30);
    });

    test('every add and remove updates selected, allowed and remaining in both the action response and the profile', async () => {
      const { s, draftId } = await newDraft();
      const a = await add(advisor, s, draftId, await optional(8));
      assert.deepEqual([a.body.schedule.credit.selectedHours, a.body.schedule.credit.remainingHours], [8, 22]);
      const b = await add(advisor, s, draftId, await optional(6));
      assert.deepEqual([b.body.schedule.credit.selectedHours, b.body.schedule.credit.remainingHours], [14, 16]);
      const profileCredit = await summaryOf(s);
      assert.deepEqual(
        [profileCredit.selectedHours, profileCredit.remainingHours], [14, 16],
        'the profile shows the same numbers as the action response',
      );
      const removed = await del(advisor, REMOVE(s, draftId, a.body.schedule.items[0].id));
      assert.deepEqual([removed.body.schedule.credit.selectedHours, removed.body.schedule.credit.remainingHours], [6, 24]);
    });

    test('mandatory hours are shown separately; revoked items and approved extra hours are reflected', async () => {
      const { s, draftId } = await newDraft();
      await seedItem(draftId, await makeCourse('m6', 'CSEN', { creditHours: 6 }), { source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true });
      await seedItem(draftId, await makeCourse('r9', 'CSEN', { creditHours: 9 }), { state: E.SCHEDULE_ITEM_STATES.REVOKED });
      await Schedule.updateOne({ _id: draftId }, { $set: { 'credit.approvedExtraHours': 4 } });
      const res = await add(advisor, s, draftId, await optional(4));
      assert.equal(res.status, 200, res.body?.message);
      const credit = res.body.schedule.credit;
      assert.equal(credit.mandatoryHours, 6);
      assert.equal(credit.selectedHours, 10, 'the revoked 9 hours are not counted');
      assert.equal(credit.approvedExtraHours, 4);
      assert.equal(credit.allowedHours, 34);
      assert.equal(credit.remainingHours, 24);
      assert.equal(credit.extraHoursNeeded, 0);
      assert.equal(credit.uncoveredHours, 0);
      assert.equal(res.body.schedule.items.length, 2, 'revoked items are not returned');
    });

    test('probation allowance (23) is what the screen shows', async () => {
      const { s } = await newDraft({ gpa: 4.0 });
      const credit = await summaryOf(s);
      assert.equal(credit.standardAllowance, 23);
      assert.equal(credit.remainingHours, 23);
    });
  });

  /* ---------------------------------------------------------------- */
  describe('Req 74: save an incomplete draft and continue later', () => {
    test('an empty draft is saved and reopened later as the same draft', async () => {
      const { s, draftId } = await newDraft();
      const later = await post(coordinator, DRAFTS(s));
      assert.equal(later.body.schedule._id, draftId);
      assert.equal((await dbDraft(draftId)).state, 'draft');
    });

    test('a partly built draft survives: same courses, same totals, revision 1, one creation log, newer updatedAt', async () => {
      const { s, draftId } = await newDraft();
      const before = await dbDraft(draftId);
      const a = await optional(4); const b = await optional(6);
      await add(advisor, s, draftId, a);
      await add(advisor, s, draftId, b);

      const resumed = await post(coordinator, DRAFTS(s));
      assert.equal(resumed.body.created, false);
      const stored = await dbDraft(draftId);
      assert.deepEqual(stored.items.map((i) => i.courseCode), [a.code, b.code]);
      assert.equal(stored.revision, 1);
      assert.ok(new Date(stored.updatedAt) > new Date(before.updatedAt));
      assert.equal(await createdLogs(draftId), 1, 'only the creation is logged, not every save');
      const eligible = (await get(advisor, ELIGIBLE(s, draftId))).body.courses.map((c) => c.code);
      assert.equal(eligible.includes(a.code) || eligible.includes(b.code), false);
      assert.equal((await get(advisor, PROFILE(s))).body.scheduleStatus.schedule.courseCount, 2);
    });

    test('editing can continue later: add more, remove one, and the draft stays consistent', async () => {
      const { s, draftId } = await newDraft();
      const first = (await add(advisor, s, draftId, await optional(4))).body.schedule.items[0];
      const second = await optional(8);
      assert.equal((await add(coordinator, s, draftId, second)).status, 200);
      assert.equal((await del(advisor, REMOVE(s, draftId, first.id))).status, 200);
      const stored = await dbDraft(draftId);
      assert.deepEqual(stored.items.map((i) => i.courseCode), [second.code]);
      assert.equal(stored.state, 'draft');
    });

    test('an incomplete draft (offered mandatory course missing) is kept as a draft and cannot be sent for review or processed', async () => {
      const { s, draftId } = await newDraft();
      const mandatory = await makeCourse('mnd', 'CSEN'); await publish(T, mandatory);
      await attempt(s, mandatory, 'failed');
      const ready = await patch(advisor, `/schedule/${draftId}/ready-for-review`);
      assert.ok(ready.status >= 400 && ready.status < 500, `ready-for-review gave ${ready.status}`);
      const processed = await patch(advisor, `/schedule/${draftId}/process`);
      assert.ok(processed.status >= 400 && processed.status < 500, `process gave ${processed.status}`);
      assert.equal((await dbDraft(draftId)).state, 'draft');
      assert.equal((await post(advisor, DRAFTS(s))).body.schedule._id, draftId, 'still resumable');
    });

    test('drafts of different students are independent', async () => {
      const one = await newDraft(); const two = await newDraft();
      await add(advisor, one.s, one.draftId, await optional(4));
      assert.equal((await dbDraft(one.draftId)).items.length, 1);
      assert.equal((await dbDraft(two.draftId)).items.length, 0);
    });
  });
});
