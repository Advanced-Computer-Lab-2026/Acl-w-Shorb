import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDraftFingerprint,
  effectiveRemainingSeats,
  evaluateTimetableMetrics,
  selectCoursesForAutoFill,
  solveTimetableAlternatives,
} from './advisingAutoScheduleSolver.js';

function makeSection(id, offering, type, groupNumber, meetings, capacity = 25, assignedCount = 0) {
  return {
    _id: id,
    offering,
    type,
    groupNumber,
    label: `${type[0].toUpperCase()}${groupNumber}`,
    meetings,
    capacity,
    assignedCount,
  };
}

function makeCourse(id, code, offeringId, contactHours, extra = {}) {
  return {
    courseId: id,
    courseCode: code,
    courseName: `${code} Name`,
    creditHours: 4,
    offeringId,
    source: 'eligible',
    isMandatory: false,
    contactHours,
    ...extra,
  };
}

test('effectiveRemainingSeats accounts for seats already held by the student draft', () => {
  const fullSection = makeSection('s1', 'o1', 'lab', 1, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'L1' }], 10, 10);
  assert.equal(effectiveRemainingSeats(fullSection, new Set()), 0);
  assert.equal(effectiveRemainingSeats(fullSection, new Set(['s1'])), 1);
});

test('solveTimetableAlternatives avoids clashes, respects capacity, and returns up to 3 diverse options', () => {
  const c1 = makeCourse('c1', 'CSEN 401', 'o1', { lecture: 2, tutorial: 2, lab: 0 });
  const c2 = makeCourse('c2', 'MATH 401', 'o2', { lecture: 2, tutorial: 0, lab: 0 });

  const sections = new Map([
    ['o1', [
      makeSection('c1-l1', 'o1', 'lecture', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'H1' }], 30, 5),
      makeSection('c1-t1', 'o1', 'tutorial', 1, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'R1' }], 10, 10), // full!
      makeSection('c1-t2', 'o1', 'tutorial', 2, [{ day: 'TUE', startMinute: 510, endMinute: 600, room: 'R2' }], 10, 2), // clashes with c2-l1
      makeSection('c1-t3', 'o1', 'tutorial', 3, [{ day: 'SUN', startMinute: 600, endMinute: 690, room: 'R3' }], 10, 2), // valid, compact day
      makeSection('c1-t4', 'o1', 'tutorial', 4, [{ day: 'WED', startMinute: 510, endMinute: 600, room: 'R4' }], 10, 2), // valid
      makeSection('c1-t5', 'o1', 'tutorial', 5, [{ day: 'THU', startMinute: 510, endMinute: 600, room: 'R5' }], 10, 2), // valid
    ]],
    ['o2', [
      makeSection('c2-l1', 'o2', 'lecture', 1, [{ day: 'TUE', startMinute: 510, endMinute: 600, room: 'H2' }], 30, 5),
    ]],
  ]);

  const result = solveTimetableAlternatives({
    courses: [c1, c2],
    sectionsByOffering: sections,
    maxAlternatives: 3,
  });

  assert.equal(result.completeFound, true);
  assert.equal(result.alternatives.length, 3);
  assert.equal(result.alternatives[0].isPartial, false);
  // Best option without preferences minimizes campus days (SUN + TUE = 2 days via c1-t3) and 0 idle minutes.
  assert.equal(result.alternatives[0].assignments[0].sections.tutorial, 'c1-t3');
  assert.equal(result.alternatives[0].metrics.campusDays, 2);
  assert.equal(result.alternatives[0].metrics.totalIdleMinutes, 0);
  // Never picks full section c1-t1 or clashing c1-t2.
  result.alternatives.forEach((alt) => {
    const tut = alt.assignments[0].sections.tutorial;
    assert.notEqual(tut, 'c1-t1');
    assert.notEqual(tut, 'c1-t2');
  });
});

test('solveTimetableAlternatives ranks alternatives by student preference priority and falls back cleanly on preference clash', () => {
  const c1 = makeCourse('c1', 'CSEN 501', 'o1', { lecture: 2, tutorial: 2, lab: 0 });
  const c2 = makeCourse('c2', 'DMET 501', 'o2', { lecture: 2, tutorial: 0, lab: 0 });

  const sections = new Map([
    ['o1', [
      makeSection('c1-l1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' }]),
      // Group 1 clashes with c2-l1 (cannot be picked despite preferred_group!)
      makeSection('c1-t1', 'o1', 'tutorial', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'R1' }]),
      // Group 2 is on THU (violates priority-1 day_off THU)
      makeSection('c1-t2', 'o1', 'tutorial', 2, [{ day: 'THU', startMinute: 510, endMinute: 600, room: 'R2' }]),
      // Group 3 is on SAT 10:00-11:30 (honors day_off THU and preferred_time_range 08:15-12:00)
      makeSection('c1-t3', 'o1', 'tutorial', 3, [{ day: 'SAT', startMinute: 600, endMinute: 690, room: 'R3' }]),
      // Group 4 is on MON 15:45-17:15 (honors day_off THU, misses preferred_time_range)
      makeSection('c1-t4', 'o1', 'tutorial', 4, [{ day: 'MON', startMinute: 945, endMinute: 1035, room: 'R4' }]),
    ]],
    ['o2', [
      makeSection('c2-l1', 'o2', 'lecture', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'H2' }]),
    ]],
  ]);

  const preferences = [
    { _id: 'p1', kind: 'day_off', priority: 1, day: 'THU' },
    { _id: 'p2', kind: 'preferred_group', priority: 2, course: 'c1', courseCode: 'CSEN 501', componentType: 'tutorial', groupNumber: 1 },
    { _id: 'p3', kind: 'preferred_time_range', priority: 3, startMinute: 495, endMinute: 720 },
  ];

  const result = solveTimetableAlternatives({
    courses: [c1, c2],
    sectionsByOffering: sections,
    preferences,
    maxAlternatives: 3,
  });

  assert.equal(result.completeFound, true);
  assert.equal(result.alternatives[0].assignments[0].sections.tutorial, 'c1-t3');
  assert.equal(result.alternatives[0].metrics.satisfiedCount, 2); // day_off THU + preferred_time_range
  assert.equal(result.alternatives[0].metrics.unsatisfiedPreferences.length, 1); // preferred_group 1 clashed
  // Option 2 satisfies day_off THU (priority 1) while Option 3 violates day_off THU.
  assert.equal(result.alternatives[1].assignments[0].sections.tutorial, 'c1-t4');
  assert.equal(result.alternatives[2].assignments[0].sections.tutorial, 'c1-t2');
});

test('solveTimetableAlternatives preserves locked slots and allows keeping a currently full held section', () => {
  const c1 = makeCourse('c1', 'CSEN 401', 'o1', { lecture: 2, tutorial: 2, lab: 0 });
  const sections = new Map([
    ['o1', [
      makeSection('c1-l1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' }]),
      makeSection('c1-l2', 'o1', 'lecture', 2, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'H2' }]),
      // Full section already held by the draft, and locked by the advisor
      makeSection('c1-t1', 'o1', 'tutorial', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'R1' }], 15, 15),
      makeSection('c1-t2', 'o1', 'tutorial', 2, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'R2' }], 15, 5),
    ]],
  ]);

  const result = solveTimetableAlternatives({
    courses: [c1],
    sectionsByOffering: sections,
    lockedSlots: [{ courseId: 'c1', type: 'tutorial', sectionId: 'c1-t1' }],
    heldSectionIds: new Set(['c1-t1']),
  });

  assert.equal(result.completeFound, true);
  assert.equal(result.alternatives.length, 1);
  // c1-l2 clashes with locked c1-t1, so only c1-l1 is feasible.
  assert.equal(result.alternatives[0].assignments[0].sections.lecture, 'c1-l1');
  assert.equal(result.alternatives[0].assignments[0].sections.tutorial, 'c1-t1');
});

test('solveTimetableAlternatives handles multi-meeting sections properly', () => {
  const math = makeCourse('m1', 'MATH 103', 'om', { lecture: 4, tutorial: 0, lab: 0 });
  const cs = makeCourse('c1', 'CSEN 102', 'oc', { lecture: 2, tutorial: 0, lab: 0 });

  const sections = new Map([
    ['om', [
      // Meets twice a week: SAT and TUE; second meeting clashes with cs-l1!
      makeSection('m-l1', 'om', 'lecture', 1, [
        { day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' },
        { day: 'TUE', startMinute: 705, endMinute: 795, room: 'H1' },
      ]),
      makeSection('m-l2', 'om', 'lecture', 2, [
        { day: 'SUN', startMinute: 510, endMinute: 600, room: 'H2' },
        { day: 'WED', startMinute: 705, endMinute: 795, room: 'H2' },
      ]),
    ]],
    ['oc', [
      makeSection('cs-l1', 'oc', 'lecture', 1, [
        { day: 'TUE', startMinute: 720, endMinute: 810, room: 'H3' },
      ]),
    ]],
  ]);

  const result = solveTimetableAlternatives({ courses: [math, cs], sectionsByOffering: sections });
  assert.equal(result.completeFound, true);
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].assignments[0].sections.lecture, 'm-l2');
});

test('solveTimetableAlternatives falls back to best-effort partial schedule with diagnostics when a lab is full or clashes', () => {
  const c1 = makeCourse('c1', 'CSEN 401', 'o1', { lecture: 2, tutorial: 0, lab: 2 }, { isMandatory: true, source: 'mandatory' });
  const c2 = makeCourse('c2', 'ELCT 401', 'o2', { lecture: 2, tutorial: 0, lab: 0 }, { isMandatory: false, source: 'eligible' });

  const sections = new Map([
    ['o1', [
      makeSection('c1-l1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' }]),
      makeSection('c1-lab1', 'o1', 'lab', 1, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'L1' }], 10, 10), // full!
    ]],
    ['o2', [
      makeSection('c2-l1', 'o2', 'lecture', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'H2' }]),
    ]],
  ]);

  const result = solveTimetableAlternatives({ courses: [c1, c2], sectionsByOffering: sections });
  assert.equal(result.completeFound, false);
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].isPartial, true);
  assert.equal(result.alternatives[0].assignedCount, 2);
  assert.equal(result.alternatives[0].requiredCount, 3);
  assert.equal(result.alternatives[0].unassignedComponents.length, 1);
  assert.equal(result.alternatives[0].unassignedComponents[0].componentType, 'lab');
  assert.equal(result.alternatives[0].unassignedComponents[0].reason, 'capacity_full');
  assert.ok(result.diagnostics.some((d) => d.code === 'capacity_full'));
});

test('solveTimetableAlternatives prioritizes mandatory courses in partial clash fallback', () => {
  const mandatoryCourse = makeCourse('c1', 'CSEN 301', 'o1', { lecture: 2, tutorial: 0, lab: 0 }, { isMandatory: true, source: 'mandatory' });
  const eligibleCourse = makeCourse('c2', 'HUMA 301', 'o2', { lecture: 2, tutorial: 0, lab: 0 }, { isMandatory: false, source: 'eligible' });

  const sections = new Map([
    ['o1', [makeSection('c1-l1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' }])]],
    ['o2', [makeSection('c2-l1', 'o2', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H2' }])]],
  ]);

  const result = solveTimetableAlternatives({ courses: [eligibleCourse, mandatoryCourse], sectionsByOffering: sections });
  assert.equal(result.completeFound, false);
  assert.equal(result.alternatives[0].assignedCount, 1);
  const c1Assign = result.alternatives[0].assignments.find((a) => a.courseId === 'c1');
  const c2Assign = result.alternatives[0].assignments.find((a) => a.courseId === 'c2');
  assert.equal(c1Assign.sections.lecture, 'c1-l1');
  assert.equal(c2Assign.sections.lecture, null);
});

test('solveTimetableAlternatives reports locked-slot self-clash immediately without invalid proposals', () => {
  const c1 = makeCourse('c1', 'CSEN 401', 'o1', { lecture: 2, tutorial: 0, lab: 0 });
  const c2 = makeCourse('c2', 'MATH 401', 'o2', { lecture: 2, tutorial: 0, lab: 0 });
  const sections = new Map([
    ['o1', [makeSection('s1', 'o1', 'lecture', 1, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'H1' }])]],
    ['o2', [makeSection('s2', 'o2', 'lecture', 1, [{ day: 'MON', startMinute: 540, endMinute: 630, room: 'H2' }])]],
  ]);

  const result = solveTimetableAlternatives({
    courses: [c1, c2],
    sectionsByOffering: sections,
    lockedSlots: [
      { courseId: 'c1', type: 'lecture', sectionId: 's1' },
      { courseId: 'c2', type: 'lecture', sectionId: 's2' },
    ],
  });
  assert.equal(result.completeFound, false);
  assert.equal(result.alternatives.length, 0);
  assert.ok(result.diagnostics.some((d) => d.code === 'locked_slot_clash'));
});

test('solveTimetableAlternatives reports searchIncomplete when node limit is hit', () => {
  const c1 = makeCourse('c1', 'CSEN 401', 'o1', { lecture: 2, tutorial: 2, lab: 2 });
  const sections = new Map([
    ['o1', [
      makeSection('l1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'H1' }]),
      makeSection('t1', 'o1', 'tutorial', 1, [{ day: 'SUN', startMinute: 510, endMinute: 600, room: 'R1' }]),
      makeSection('lab1', 'o1', 'lab', 1, [{ day: 'MON', startMinute: 510, endMinute: 600, room: 'L1' }]),
    ]],
  ]);

  const result = solveTimetableAlternatives({
    courses: [c1],
    sectionsByOffering: sections,
    limits: { maxNodes: 1, maxPartialNodes: 1, maxCandidates: 10 },
  });
  assert.equal(result.searchIncomplete, true);
});

test('selectCoursesForAutoFill selects mandatory first, respects allowance, and prioritizes eligible courses cleanly', () => {
  const mandatory = [
    { courseId: 'm1', courseCode: 'CSEN 202', courseName: 'Data Structures', creditHours: 6 },
    { courseId: 'm2', courseCode: 'PHYS 101', courseName: 'Physics', creditHours: 4 }, // not offered
  ];
  const eligible = [
    { id: 'e1', code: 'HUMA 401', name: 'Ethics', creditHours: 2, courseType: 'huma', recommendedSemester: 4 },
    { id: 'e2', code: 'CSEN 401', name: 'Algorithms', creditHours: 6, courseType: 'core', recommendedSemester: 4 },
    { id: 'e3', code: 'CSEN 301', name: 'Architecture', creditHours: 4, courseType: 'core', recommendedSemester: 3 },
    { id: 'e4', code: 'CSEN 501', name: 'Databases', creditHours: 6, courseType: 'core', recommendedSemester: 5 },
  ];

  const { coursesToAdd, skippedCourses, projectedSelectedHours } = selectCoursesForAutoFill({
    mandatory,
    eligible,
    existingItems: [],
    offeredCourseIds: new Set(['m1', 'e1', 'e2', 'e3', 'e4']),
    allowance: 16,
  });

  // m1 (6h) + e3 (sem 3 core, 4h) + e2 (sem 4 core, 6h) = 16h; e1 & e4 don't fit.
  assert.deepEqual(coursesToAdd.map((c) => c.courseCode), ['CSEN 202', 'CSEN 301', 'CSEN 401']);
  assert.equal(projectedSelectedHours, 16);
  assert.equal(skippedCourses.length, 1);
  assert.equal(skippedCourses[0].courseCode, 'PHYS 101');
});

test('evaluateTimetableMetrics computes idle gaps and avoided_time_range accurately', () => {
  const metrics = evaluateTimetableMetrics([
    {
      courseId: 'c1',
      courseCode: 'CSEN 401',
      componentType: 'lecture',
      section: makeSection('s1', 'o1', 'lecture', 1, [{ day: 'SAT', startMinute: 495, endMinute: 585, room: 'H1' }]),
    },
    {
      courseId: 'c2',
      courseCode: 'MATH 401',
      componentType: 'lecture',
      section: makeSection('s2', 'o2', 'lecture', 1, [{ day: 'SAT', startMinute: 705, endMinute: 795, room: 'H2' }]),
    },
  ], [
    { _id: 'p1', kind: 'avoided_time_range', priority: 1, startMinute: 840, endMinute: 1035 },
    { _id: 'p2', kind: 'preferred_day', priority: 2, day: 'SAT' },
  ]);

  assert.equal(metrics.campusDays, 1);
  assert.equal(metrics.totalIdleMinutes, 120); // 705 - 585
  assert.equal(metrics.satisfiedCount, 2);
});

test('computeDraftFingerprint changes whenever schedule sections or items change', () => {
  assert.equal(computeDraftFingerprint(null), 'none');
  const base = {
    _id: 'sched1',
    state: 'draft',
    revision: 1,
    updatedAt: new Date('2026-11-01T10:00:00Z'),
    items: [{ _id: 'i1', course: 'c1', source: 'mandatory', state: 'active', sections: { lecture: 'l1' } }],
  };
  const changed = {
    ...base,
    items: [{ _id: 'i1', course: 'c1', source: 'mandatory', state: 'active', sections: { lecture: 'l2' } }],
  };
  assert.notEqual(computeDraftFingerprint(base), computeDraftFingerprint(changed));
});
