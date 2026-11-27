// Req 54, 55: a student's own academic history and transcript are for advising students only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { getMyAcademicHistory } from './academicHistoryController.js';

const res = { json: () => assert.fail('a normal student must not get an academic history') };

test('R54/R55: a normal student cannot load their own academic history (403)', async () => {
  const req = { user: { _id: '0'.repeat(24), role: E.ROLES.STUDENT, studentType: E.STUDENT_TYPES.NORMAL } };
  await assert.rejects(() => getMyAcademicHistory(req, res), (err) => err.status === 403 || err.statusCode === 403);
});
