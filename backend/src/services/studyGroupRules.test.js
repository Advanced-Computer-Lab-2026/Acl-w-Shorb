// Reqs 28-30: study-group tags on offering slots (pure rules in courseOfferingRules.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStudyGroupTag, tutorialGroupProblem, slotNumberKey, taggableCohorts, isEligibleCohort, sectionLabel,
} from './courseOfferingRules.js';

const eligible = [{ major: 'CS', semester: 5 }, { major: 'ALL', semester: 9 }];

test('a tag needs major, semester and study group together', () => {
  assert.equal(parseStudyGroupTag({}, eligible), null);
  assert.equal(parseStudyGroupTag({ major: '', semester: null, studyGroup: undefined }, eligible), null);
  assert.deepEqual(parseStudyGroupTag({ major: 'cs', semester: '5', studyGroup: '2' }, eligible), { major: 'CS', semester: 5, studyGroup: 2 });
  assert.throws(() => parseStudyGroupTag({ major: 'CS', semester: 5 }, eligible), /together/);
});

test('a tag must be one of the offering\'s eligible groups (ALL covers CS and DMET)', () => {
  assert.throws(() => parseStudyGroupTag({ major: 'DMET', semester: 5, studyGroup: 1 }, eligible), /not one of this offering's eligible groups/);
  assert.deepEqual(parseStudyGroupTag({ major: 'DMET', semester: 9, studyGroup: 1 }, eligible), { major: 'DMET', semester: 9, studyGroup: 1 });
  assert.throws(() => parseStudyGroupTag({ major: 'UNDECLARED', semester: 5, studyGroup: 1 }, eligible), /Major must be/);
  assert.throws(() => parseStudyGroupTag({ major: 'CS', semester: 5, studyGroup: 0 }, eligible), /Study group/);
  assert.equal(isEligibleCohort(eligible, 'CS', 9), true);
  assert.equal(isEligibleCohort(eligible, 'CS', 7), false);
});

test('taggable cohorts expand ALL into CS and DMET', () => {
  assert.deepEqual(taggableCohorts(eligible), [
    { major: 'CS', semester: 5 }, { major: 'CS', semester: 9 }, { major: 'DMET', semester: 9 },
  ]);
});

test('numbers count per type and cohort, so CS 5 and DMET 5 can both have Tutorial 1', () => {
  const cs = { type: 'tutorial', major: 'CS', semester: 5 };
  const dmet = { type: 'tutorial', major: 'DMET', semester: 5 };
  assert.notEqual(slotNumberKey(cs), slotNumberKey(dmet));
  assert.equal(slotNumberKey({ type: 'tutorial' }), slotNumberKey({ type: 'tutorial', major: undefined }));
  assert.equal(sectionLabel({ type: 'tutorial', groupNumber: 1, major: 'CS', semester: 5 }, 'CSEN 501'), 'CSEN 501 Tutorial 1 (CS 5)');
  assert.equal(sectionLabel({ type: 'tutorial', groupNumber: 1 }, 'CSEN 501'), 'CSEN 501 Tutorial 1');
});

test('Tut N and Lab N of a cohort belong to one study group in every course', () => {
  const others = [
    { _id: 'a', type: 'tutorial', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 1, courseCode: 'MATH 501' },
    { _id: 'b', type: 'tutorial', major: 'DMET', semester: 5, groupNumber: 3, studyGroup: 2, courseCode: 'MATH 501' },
  ];
  // Same group as MATH 501's Tut 3: fine. DMET's Tut 3 is another cohort and does not count.
  assert.equal(tutorialGroupProblem({ type: 'tutorial', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 1 }, others), null);
  // Group 2 while MATH 501 Tut 3 is in Group 1: refused, for tutorials and labs alike.
  assert.match(tutorialGroupProblem({ type: 'tutorial', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 2 }, others), /must be in Group 1/);
  assert.match(tutorialGroupProblem({ type: 'lab', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 2 }, others), /Lab 3 must be in Group 1/);
  // Lectures and untagged slots are not numbered by tutorial.
  assert.equal(tutorialGroupProblem({ type: 'lecture', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 2 }, others), null);
  assert.equal(tutorialGroupProblem({ type: 'tutorial', groupNumber: 3 }, others), null);
  // A slot is not compared with its own old version.
  assert.equal(tutorialGroupProblem({ _id: 'a', type: 'tutorial', major: 'CS', semester: 5, groupNumber: 3, studyGroup: 2 }, others.slice(0, 1)), null);
});
