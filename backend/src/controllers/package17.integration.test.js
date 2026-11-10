import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { package17Fixture } from '../testSupport/package17Fixture.js';
import { AcademicTerm, CourseOffering, Schedule, ScheduleActivity, Section, ExtraHoursRequest, GraduationPlan, SwapRequest } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';
import personSnapshot from '../utils/personSnapshot.js';

test('package 17 protected HTTP routes and isolated database transactions', { skip: process.env.PACKAGE17_INTEGRATION !== '1', timeout: 120000 }, async (t) => {
  const fixture = await package17Fixture();
  t.after(fixture.cleanup);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'package17-isolated-tests-only';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, method, path, body) => {
    let cookie;
    if (user) setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
  };
  const [coordinator, admin, advisor] = fixture.staff;
  const body = { sourceTerm: String(fixture.source._id), targetTerm: String(fixture.target._id) };

  await t.test('authorization denies anonymous, advisor and student access', async () => {
    assert.equal((await api(null, 'GET', '/coordinator/pending-work')).status, 401);
    for (const user of [advisor, fixture.students[0]]) {
      assert.equal((await api(user, 'GET', '/schedule-activity')).status, 403);
      assert.equal((await api(user, 'GET', '/schedule-activity/export')).status, 403);
      assert.equal((await api(user, 'GET', '/coordinator/pending-work')).status, 403);
    }
    assert.equal((await api(coordinator, 'POST', '/course-offerings/duplicate', body)).status, 403);
  });
  await t.test('duplication creates drafts with fresh seats, flags conflicts and preserves source', async () => {
    const otherCourse = await fixture.course.constructor.create({ code: 'CSEN 501', name: 'Databases', creditHours: 2, contactHours: { lecture: 2 }, courseType: 'core', offeringSeasons: ['winter'] });
    const existing = await CourseOffering.create({ term: fixture.target._id, course: otherCourse._id, courseCode: otherCourse.code, instructors: fixture.offering.instructors });
    await Section.create({ ...fixture.section.toObject(), _id: new mongoose.Types.ObjectId(), offering: existing._id, term: fixture.target._id, course: otherCourse._id, assignedCount: 0 });
    const result = await api(admin, 'POST', '/course-offerings/duplicate', body);
    assert.equal(result.status, 201, JSON.stringify(result.body));
    assert.equal(result.body.copied.length, 1);
    assert.equal(result.body.copied[0].conflicts.length, 2);
    const copy = await CourseOffering.findById(result.body.copied[0].id).lean();
    assert.equal(copy.status, 'draft'); assert.equal(copy.publishedAt, undefined);
    const slot = await Section.findOne({ offering: copy._id });
    assert.equal(slot.assignedCount, 0); assert.equal(slot.remainingCapacity, 40);
    assert.equal((await Section.findById(fixture.section._id)).assignedCount, 12);
    assert.equal((await api(admin, 'POST', '/course-offerings/duplicate', body)).body.skipped.length, 1);
    assert.equal((await api(admin, 'POST', '/course-offerings/duplicate', { sourceTerm: body.targetTerm, targetTerm: body.sourceTerm })).status, 400);
  });
  await t.test('a failed section copy rolls back offering inserts; concurrent copies do not overwrite', async (t) => {
    const currentYear = Number(fixture.target.academicYear.slice(0, 4)) + 1;
    const next = await AcademicTerm.create({ academicYear: `${currentYear}/${currentYear + 1}`, season: 'winter', termStart: `${currentYear}-08-25`, termEnd: `${currentYear + 1}-02-01`, teachingStart: `${currentYear}-09-01`, teachingEnd: `${currentYear + 1}-01-15`, advisingDeadline: `${currentYear}-09-10`, swapDeadline: `${currentYear}-09-10` });
    const args = { ...body, targetTerm: String(next._id) };
    const fail = t.mock.method(Section, 'insertMany', async () => { throw Object.assign(new Error('Simulated section failure'), { status: 409 }); });
    assert.equal((await api(admin, 'POST', '/course-offerings/duplicate', args)).status, 409);
    assert.equal(await CourseOffering.countDocuments({ term: next._id }), 0);
    fail.mock.restore();
    const responses = await Promise.all([api(admin, 'POST', '/course-offerings/duplicate', args), api(admin, 'POST', '/course-offerings/duplicate', args)]);
    assert.ok(responses.every((r) => [201, 409].includes(r.status)));
    assert.equal(await CourseOffering.countDocuments({ term: next._id }), 1);
    assert.equal(await Section.countDocuments({ term: next._id }), 1);
  });
  await t.test('processing and reopening append snapshots automatically; rollback removes both writes', async () => {
    await mongoose.connection.transaction(async (session) => {
      const schedule = await Schedule.findById(fixture.schedule._id).session(session);
      schedule.state = 'processed'; schedule.processedAt = new Date(); schedule.processedBy = personSnapshot(advisor);
      await schedule.save({ session });
    });
    assert.equal(await ScheduleActivity.countDocuments({ action: 'processed' }), 1);
    assert.equal((await ScheduleActivity.findOne({ action: 'processed' })).studentName, fixture.students[0].fullName);
    await assert.rejects(mongoose.connection.transaction(async (session) => {
      await Schedule.updateOne({ _id: fixture.schedule._id }, { $set: { state: 'draft', lastReopenedBy: personSnapshot(coordinator), lastReopenedAt: new Date(), lastReopenReason: 'Rollback test' }, $inc: { revision: 1 } }, { session });
      throw new Error('rollback');
    }), /rollback/);
    assert.equal((await Schedule.findById(fixture.schedule._id)).state, 'processed');
    assert.equal(await ScheduleActivity.countDocuments({ action: 'reopened' }), 0);
    await mongoose.connection.transaction(async (session) => {
      await Schedule.updateOne({ _id: fixture.schedule._id }, { $set: { state: 'draft', lastReopenedBy: personSnapshot(coordinator), lastReopenedAt: new Date(), lastReopenReason: 'Correct the lab allocation' }, $inc: { revision: 1 } }, { session });
    });
    assert.equal(await ScheduleActivity.countDocuments({ action: 'reopened', scheduleRevision: 2 }), 1);
    assert.equal((await ScheduleActivity.findOne({ action: 'reopened' })).studentName, fixture.students[0].fullName);
    await assert.rejects(Schedule.updateOne({ _id: fixture.schedule._id }, { $set: { state: 'processed', processedBy: personSnapshot(advisor) } }), /requires a database transaction/);
    await assert.rejects(mongoose.connection.transaction(async (session) => {
      await Schedule.updateOne({ _id: fixture.schedule._id }, { $set: { state: 'processed', processedBy: {} } }, { session });
    }), /staff member snapshot/);
    await assert.rejects(ScheduleActivity.updateMany({}, { $set: { reason: 'tampered' } }), /append-only/);
    const stored = await ScheduleActivity.findOne({ action: 'reopened' });
    stored.reason = 'tampered';
    await assert.rejects(stored.save(), /append-only/);
  });
  await t.test('history filter, student scope and CSV match persisted activity snapshots', async () => {
    const result = await api(admin, 'GET', `/schedule-activity?student=${fixture.students[0]._id}&action=reopened&search=coordinator`);
    assert.equal(result.status, 200); assert.equal(result.body.total, 1);
    assert.equal(result.body.entries[0].reason, 'Correct the lab allocation');
    assert.equal(result.body.entries[0].studentName, fixture.students[0].fullName);
    const csv = await api(coordinator, 'GET', `/schedule-activity/export?action=reopened&search=coordinator`);
    assert.equal(csv.status, 200); assert.match(csv.body, /Correct the lab allocation/); assert.doesNotMatch(csv.body, /"processed"/);
    assert.ok(csv.body.includes(`"${fixture.students[0].fullName}"`));
    assert.equal((await api(admin, 'GET', '/schedule-activity?from=2026-02-30')).status, 400);
    assert.equal((await api(admin, 'GET', `/schedule-activity?student=${fixture.students[1]._id}`)).status, 403);
  });
  await t.test('CSV includes all filtered pages, including quoted reasons and safe spreadsheet cells', async () => {
    const entry = await ScheduleActivity.findOne({ action: 'processed' }).lean();
    await ScheduleActivity.insertMany(Array.from({ length: 29 }, (_, i) => ({ ...entry, _id: new mongoose.Types.ObjectId(), studentName: i === 0 ? '=FORMULA()' : 'Sara Hassan' })));
    const page = await api(admin, 'GET', '/schedule-activity?action=processed&page=2');
    assert.equal(page.body.total, 30); assert.equal(page.body.entries.length, 5);
    const csv = await api(admin, 'GET', '/schedule-activity/export?action=processed&page=2');
    assert.equal(csv.body.trim().split('\r\n').length, 31);
    assert.match(csv.body, /'=FORMULA\(\)/);
  });
  await t.test('dashboard derives pending requests from real records and excludes private drafts', async () => {
    await ExtraHoursRequest.create({ term: fixture.target._id, student: fixture.students[0]._id, courses: [{ course: fixture.course._id, courseCode: fixture.course.code, creditHours: 2, isRepeated: false, pricePerHour: 800 }], decision: { status: 'pending' } });
    await GraduationPlan.create({ student: fixture.students[0]._id, createdBy: personSnapshot(advisor), status: 'draft' });
    const response = await api(coordinator, 'GET', '/coordinator/pending-work?groupBy=requestType');
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.total, 2);
    const row = response.body.students.find((s) => s.id === String(fixture.students[0]._id));
    assert.equal(row.status, 'pending_approval'); assert.deepEqual(row.pendingRequestTypes, ['extra_hours']);
    assert.equal((await api(coordinator, 'GET', '/coordinator/pending-work?groupBy=invalid')).status, 400);
  });
  await t.test('sorted lifecycle updates audit the schedule actually selected in either direction', async () => {
    for (const direction of [-1, 1]) {
      const schedules = await Schedule.create([10, 20].map((revision) => ({
        student: fixture.students[0]._id, studentId: fixture.students[0].studentId,
        term: fixture.target._id, kind: 'advising', state: 'ready_for_review', revision,
      })));
      const ids = schedules.map((schedule) => schedule._id);
      await mongoose.connection.transaction(async (session) => {
        const changed = await Schedule.findOneAndUpdate(
          { _id: { $in: ids }, state: 'ready_for_review' },
          { $set: { state: 'processed', processedBy: personSnapshot(advisor), processedAt: new Date() } },
          { session, sort: { revision: direction }, returnDocument: 'after' },
        );
        assert.equal(changed.revision, direction === -1 ? 20 : 10);
        const entries = await ScheduleActivity.find({ schedule: { $in: ids } }).session(session).lean();
        assert.equal(entries.length, 1);
        assert.equal(String(entries[0].schedule), String(changed._id));
        assert.equal(entries[0].scheduleRevision, changed.revision);
        assert.equal((await Schedule.findOne({ _id: { $in: ids, $ne: changed._id } }).session(session)).state, 'ready_for_review');
      });
    }
  });
  await t.test('dashboard reflects reassignment after a swap and keeps the swap history', async () => {
    const student = fixture.students[1];
    const schedule = await Schedule.create({ student: student._id, studentId: student.studentId,
      term: fixture.target._id, kind: 'standard', state: 'processed', processedAt: new Date('2026-10-01'),
    });
    await SwapRequest.create({ term: fixture.target._id, requester: student._id, requesterSchedule: schedule._id,
      currentGroup: new mongoose.Types.ObjectId(), desiredGroups: [new mongoose.Types.ObjectId()],
      courseSignature: 'MATH 501', status: 'completed', completedAt: new Date('2026-11-01'), expiresAt: new Date('2026-11-02'),
    });
    const readRow = async () => {
      const response = await api(coordinator, 'GET', '/coordinator/pending-work?studentType=normal');
      assert.equal(response.status, 200);
      return response.body.students.find((row) => row.id === String(student._id));
    };
    assert.equal((await readRow()).status, 'swap_completed');
    await Schedule.updateOne({ _id: schedule._id }, { $set: { processedAt: new Date('2026-11-05') }, $inc: { revision: 1 } });
    const result = await readRow();
    assert.equal(result.status, 'schedule_assigned');
    assert.equal(result.swaps.length, 1);
    assert.equal(result.swaps[0].status, 'completed');
    const filtered = await api(coordinator, 'GET', '/coordinator/pending-work?status=schedule_assigned');
    assert.ok(filtered.body.students.some((row) => row.id === String(student._id)));
    const stale = await api(coordinator, 'GET', '/coordinator/pending-work?status=swap_completed');
    assert.ok(!stale.body.students.some((row) => row.id === String(student._id)));
  });
});
