import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import models, { AcademicTerm, Course, CourseAttempt, CourseOffering, ExtraHoursRequest, Schedule, Staff, Student } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

test('Sprint 2 package 17 extra-hours HTTP and persistence', { skip: process.env.EXTRA_HOURS_INTEGRATION !== '1', timeout: 180000 }, async (t) => {
  const dbName = `acl_extra_test_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  t.after(async () => {
    if (mongoose.connection.name !== dbName || !dbName.startsWith('acl_extra_test_')) throw new Error('Refusing to drop a non-test database');
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  });
  await Promise.all([...new Set(Object.values(models))].map((model) => model.init()));
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'extra-hours-isolated-test-only';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, method, path = '', body) => {
    let cookie;
    if (user) setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/extra-hours-requests${path}`, {
      method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };
  const [advisor, otherAdvisor, coordinator, admin] = await Staff.create([
    { role: 'advisor', advising: { isMember: true }, fullName: 'Requesting Advisor', email: 'extra.advisor@guc.edu.eg', passwordHash: 'test-only' },
    { role: 'advisor', advising: { isMember: true }, fullName: 'Other Advisor', email: 'extra.other@guc.edu.eg', passwordHash: 'test-only' },
    { role: 'coordinator', fullName: 'Review Coordinator', email: 'extra.coordinator@guc.edu.eg', passwordHash: 'test-only' },
    { role: 'administrator', fullName: 'Administrator', email: 'extra.admin@guc.edu.eg', passwordHash: 'test-only' },
  ]);
  const year = Math.max(2026, new Date().getUTCFullYear());
  const term = await AcademicTerm.create({ academicYear: `${year}/${year + 1}`, season: 'winter', termStart: `${year}-08-25`, termEnd: `${year + 1}-02-01`, teachingStart: `${year}-09-01`, teachingEnd: `${year + 1}-01-15`, advisingDeadline: `${year}-09-10`, swapDeadline: `${year}-09-10`, installment: { label: `Winter ${year}/${year + 1} next installment`, dueDate: `${year + 1}-02-15` }, isCurrent: true });
  const courses = await Course.create([30, 1, 2, 4, 2].map((creditHours, i) => ({ code: `CSEN ${500 + i}`, name: `Extra-hours test course ${i}`, creditHours, courseType: 'core', placements: [{ major: 'CS', semester: 5 }], offeringSeasons: ['winter'] })));
  const offerings = await CourseOffering.create(courses.map((course) => ({ course: course._id, courseCode: course.code, term: term._id, status: 'published', eligibleGroups: [{ major: 'CS', semester: 5 }] })));
  const createStudent = async (number, extra = {}) => {
    const student = await Student.create({ fullName: `Advising Student ${number}`, email: `extra.student${number}@student.guc.edu.eg`, studentId: `64-${10000 + number}`, studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id, passwordHash: 'test-only', ...extra });
    const schedule = await Schedule.create({ student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state: 'draft', credit: { standardAllowance: 30 },
      items: [{ course: courses[0]._id, courseCode: courses[0].code, creditHours: 30, offering: offerings[0]._id, source: 'eligible', state: 'active' }],
    });
    return { student, schedule };
  };
  const main = await createStudent(1);
  const second = await createStudent(2);
  const normal = await Student.create({ fullName: 'Normal Student', email: 'extra.normal@student.guc.edu.eg', studentId: '64-19999', studentType: 'normal', major: 'CS', currentSemester: 5, passwordHash: 'test-only' });
  await CourseAttempt.create({ student: main.student._id, course: courses[2]._id, courseCode: courses[2].code, creditHours: 2, academicYear: `${year - 1}/${year}`, season: 'winter', result: 'failed' });
  const bodyFor = (student, indices = [1, 2]) => ({ student: String(student._id), courses: indices.map((i) => String(courses[i]._id)), requestedHours: indices.reduce((sum, i) => sum + courses[i].creditHours, 0) });
  let request;
  await t.test('published offerings must permit the student major and semester', async () => {
    await CourseOffering.updateOne({ _id: offerings[1]._id }, { $set: { eligibleGroups: [{ major: 'DMET', semester: 5 }, { major: 'CS', semester: 6 }] } });
    try {
      const options = await api(advisor, 'GET', `/options/${main.student._id}`);
      assert.equal(options.status, 200);
      assert.ok(!options.body.courses.some((course) => course.id === String(courses[1]._id)));
      assert.equal((await api(advisor, 'POST', '/preview', bodyFor(main.student, [1]))).status, 400);
      assert.equal((await api(advisor, 'POST', '', bodyFor(main.student, [1]))).status, 400);
    } finally {
      await CourseOffering.updateOne({ _id: offerings[1]._id }, { $set: { eligibleGroups: [{ major: 'ALL', semester: 5 }] } });
    }
    assert.equal((await api(advisor, 'POST', '/preview', bodyFor(main.student, [1]))).status, 200);
  });
  await t.test('permissions reject anonymous, normal student, Administrator and non-Advisor writes', async () => {
    assert.equal((await api(null, 'GET')).status, 401);
    for (const user of [normal, admin]) assert.equal((await api(user, 'GET')).status, 403);
    for (const user of [normal, main.student, coordinator, admin]) assert.equal((await api(user, 'POST', '', bodyFor(main.student))).status, 403);
    assert.equal((await api(coordinator, 'GET', `/options/${main.student._id}`)).status, 403);
    assert.equal((await api(advisor, 'GET', '/options/bad')).status, 400);
  });
  await t.test('submission computes cost server-side, validates hours, and persists pending history', async () => {
    const preview = await api(advisor, 'POST', '/preview', { ...bodyFor(main.student), pricePerHour: 1, isRepeated: false });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.totalCost, 2800);
    assert.equal(preview.body.eligibility.resultingTotalHours, 33);
    assert.equal((await api(advisor, 'POST', '', { ...bodyFor(main.student), requestedHours: 1 })).status, 400);
    const response = await api(advisor, 'POST', '', bodyFor(main.student));
    assert.equal(response.status, 201, JSON.stringify(response.body)); request = response.body;
    assert.equal(request.decision.status, 'pending'); assert.equal(request.totalCost, 2800);
    assert.equal(request.history[0].to, 'pending');
    assert.equal((await api(advisor, 'POST', '', bodyFor(main.student))).status, 409);
    assert.equal((await Schedule.findById(main.schedule._id)).items.length, 1);
  });
  await t.test('Coordinator combined filters and student/Advisor ownership remain scoped', async () => {
    const path = `?search=64-10001&advisor=${advisor._id}&decision=pending&settlementStatus=not_applicable`;
    const list = await api(coordinator, 'GET', path);
    assert.equal(list.body.total, 1); assert.equal(list.body.advisors.length, 1);
    assert.equal((await api(coordinator, 'GET', '?search=%28')).status, 200);
    assert.equal((await api(coordinator, 'GET', '?decision=invalid')).status, 400);
    assert.equal((await api(otherAdvisor, 'GET')).body.total, 0);
    assert.equal((await api(otherAdvisor, 'GET', `/${request._id}`)).status, 404);
    assert.equal((await api(second.student, 'GET', `/${request._id}`)).status, 404);
    assert.equal((await api(main.student, 'GET', `/${request._id}`)).body.history[0].to, 'pending');
    assert.equal((await api(main.student, 'GET', `?student=${second.student._id}`)).status, 403);
  });
  await t.test('approval revalidates current facts, requires a note and never activates the courses', async () => {
    assert.equal((await api(coordinator, 'POST', `/${request._id}/decision`, { status: 'approved', note: ' ' })).status, 400);
    await Student.updateOne({ _id: main.student._id }, { $set: { academicStanding: 'probation' } });
    assert.equal((await api(coordinator, 'POST', `/${request._id}/decision`, { status: 'approved', note: 'Review' })).status, 400);
    assert.equal((await ExtraHoursRequest.findById(request._id)).decision.status, 'pending');
    await Student.updateOne({ _id: main.student._id }, { $set: { academicStanding: 'good' } });
    const response = await api(coordinator, 'POST', `/${request._id}/decision`, { status: 'approved', note: 'Eligibility and itemized cost confirmed.' });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.settlement.status, 'awaiting_payment_choice');
    assert.equal(response.body.activatedAt, undefined);
    assert.deepEqual(response.body.history.map((entry) => entry.to), ['pending', 'approved', 'awaiting_payment_choice']);
    const schedule = await Schedule.findById(main.schedule._id);
    assert.equal(schedule.items.length, 1); assert.equal(schedule.credit.approvedExtraHours, 0); assert.equal(schedule.credit.selectedHours, 30);
    assert.equal((await api(advisor, 'POST', `/${request._id}/withdraw`)).status, 409);
    assert.equal((await api(coordinator, 'POST', `/${request._id}/decision`, { status: 'rejected', note: 'Too late' })).status, 409);
  });
  await t.test('only the submitting Advisor may withdraw a pending request; rejected requests stay final', async () => {
    const created = await api(advisor, 'POST', '', bodyFor(second.student, [2]));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await api(otherAdvisor, 'POST', `/${created.body._id}/withdraw`)).status, 409);
    assert.equal((await api(coordinator, 'POST', `/${created.body._id}/withdraw`)).status, 403);
    assert.equal((await api(advisor, 'POST', `/${created.body._id}/withdraw`)).body.decision.status, 'withdrawn');
    assert.equal((await api(advisor, 'POST', `/${created.body._id}/withdraw`)).status, 409);
    const replacement = await api(advisor, 'POST', '', bodyFor(second.student, [2]));
    assert.equal(replacement.status, 201);
    assert.equal((await api(coordinator, 'POST', `/${replacement.body._id}/decision`, { status: 'rejected', note: 'Please adjust the requested courses.' })).body.decision.status, 'rejected');
    assert.equal((await api(advisor, 'POST', `/${replacement.body._id}/withdraw`)).status, 409);
  });
  await t.test('concurrent requests cannot bypass the aggregate hour limit', async () => {
    const concurrent = await createStudent(3);
    const responses = await Promise.all([api(advisor, 'POST', '', bodyFor(concurrent.student, [2])), api(advisor, 'POST', '', bodyFor(concurrent.student, [4]))]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 400]);
    assert.equal(await ExtraHoursRequest.countDocuments({ student: concurrent.student._id }), 1);
  });
  await t.test('concurrent approval and withdrawal produce one valid terminal decision and history', async () => {
    const racing = await createStudent(4);
    const created = await api(advisor, 'POST', '', bodyFor(racing.student, [2]));
    const results = await Promise.all([api(coordinator, 'POST', `/${created.body._id}/decision`, { status: 'approved', note: 'Verified' }), api(advisor, 'POST', `/${created.body._id}/withdraw`)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const stored = await ExtraHoursRequest.findById(created.body._id);
    assert.ok(['approved', 'withdrawn'].includes(stored.decision.status));
    assert.equal(stored.history.filter((h) => ['approved', 'withdrawn'].includes(h.to)).length, 1);
  });
  await t.test('approval refuses superseded schedules and changed course cost snapshots', async () => {
    const stale = await createStudent(5);
    const created = await api(advisor, 'POST', '', bodyFor(stale.student, [2]));
    assert.equal(created.status, 201);
    // The unique index allows only one open advising draft per student and term. Retire the
    // old draft before inserting its newer replacement so this test reaches the stale-request guard.
    await Schedule.updateOne({ _id: stale.schedule._id }, { $set: { state: 'ready_for_review' } });
    await Schedule.create({ ...stale.schedule.toObject(), _id: new mongoose.Types.ObjectId(), revision: 2, state: 'draft' });
    assert.equal((await api(coordinator, 'POST', `/${created.body._id}/decision`, { status: 'approved', note: 'Review' })).status, 409);
    const changed = await createStudent(6);
    const priced = await api(advisor, 'POST', '', bodyFor(changed.student, [2]));
    assert.equal(priced.status, 201);
    await Course.updateOne({ _id: courses[2]._id }, { $set: { creditHours: 1 } });
    try {
      assert.equal((await api(coordinator, 'POST', `/${priced.body._id}/decision`, { status: 'approved', note: 'Review' })).status, 409);
      assert.equal((await ExtraHoursRequest.findById(priced.body._id)).decision.status, 'pending');
    } finally { await Course.updateOne({ _id: courses[2]._id }, { $set: { creditHours: 2 } }); }
  });
  await t.test('Req 60 + 83 (TA 2026-11-20): bachelor semester skips the 34 / +3 limits, caps companions, covers in-draft courses', async () => {
    const make = (code, creditHours, courseType = 'core', extra = {}) => ({ code, name: `Bachelor test ${code}`, creditHours, courseType, placements: [{ major: 'CS', semester: 8 }], offeringSeasons: ['winter'], ...extra });
    const [proj, mand, c1, c2, h1, h2] = await Course.create([
      make('CSEN 890', 12, 'core', { isBachelorProject: true }), make('CSEN 891', 6), make('CSEN 892', 4), make('CSEN 893', 4),
      make('DE 894', 2, 'huma', { discipline: 'german' }), make('DE 895', 2, 'huma', { discipline: 'german' }),
    ]);
    const offs = await CourseOffering.create([proj, mand, c1, c2, h1, h2].map((course) => ({ course: course._id, courseCode: course.code, term: term._id, status: 'published', eligibleGroups: [{ major: 'CS', semester: 8 }] })));
    // The failed mandatory course has no offering group for semester 8: it is requestable because it is in the draft.
    await CourseOffering.updateOne({ _id: offs[1]._id }, { $set: { eligibleGroups: [{ major: 'CS', semester: 6 }] } });
    const student = await Student.create({ fullName: 'Bachelor Student', email: 'extra.bachelor@student.guc.edu.eg', studentId: '64-18888', studentType: 'advising', major: 'CS', currentSemester: 8, assignedAdvisor: advisor._id, passwordHash: 'test-only', graduatingWithinOneYear: false });
    await CourseAttempt.create({ student: student._id, course: mand._id, courseCode: mand.code, creditHours: 6, academicYear: `${year - 1}/${year}`, season: 'winter', result: 'failed' });
    const schedule = await Schedule.create({ student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state: 'draft', credit: { standardAllowance: 24 },
      items: [
        { course: mand._id, courseCode: mand.code, creditHours: 6, offering: offs[1]._id, source: 'mandatory', isMandatory: true, isRepeated: true, state: 'active' },
        { course: proj._id, courseCode: proj.code, creditHours: 24, offering: offs[0]._id, source: 'bachelor_project', state: 'active', bachelorProjectSeason: 'winter' },
      ],
    });
    const body = (list) => ({ student: String(student._id), courses: list.map((c) => String(c._id)), requestedHours: list.reduce((sum, c) => sum + c.creditHours, 0) });

    const options = await api(advisor, 'GET', `/options/${student._id}`);
    assert.equal(options.status, 200, JSON.stringify(options.body));
    assert.equal(options.body.bachelorSemester, true);
    assert.deepEqual(options.body.courses.filter((c) => c.inSchedule).map((c) => c.code), [mand.code], 'the in-draft mandatory course is offered first');
    assert.ok(!options.body.courses.some((c) => c.code === proj.code), 'the project itself is never requestable');

    const tooMany = await api(advisor, 'POST', '/preview', body([mand, c1, c2]));
    assert.equal(tooMany.status, 200);
    assert.equal(tooMany.body.eligibility.passed, false);
    assert.match(tooMany.body.eligibility.checks.find((c) => c.rule === 'bachelor_companions').message, /At most 2 core/);
    assert.equal((await api(advisor, 'POST', '', body([mand, c1, c2]))).status, 400);

    const preview = await api(advisor, 'POST', '/preview', body([mand, c1, h1, h2]));
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.eligibility.resultingTotalHours, 38, '24 project + 6 + 4 + 2 + 2: above 34 and above 24 + 3');
    assert.equal(preview.body.eligibility.passed, true, JSON.stringify(preview.body.eligibility.checks));
    assert.equal(preview.body.eligibility.maxTotalHours, null);
    assert.equal(preview.body.totalCost, 6 * 1000 + 8 * 800, 'repeated course at the repeat rate');

    const created = await api(advisor, 'POST', '', body([mand, c1, h1, h2]));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.eligibility.bachelorSemester, true);
    assert.ok(created.body.courses.every((c) => c.isBachelorCompanion));
    // The mandatory course is now reserved by this request, so it cannot be requested twice.
    assert.equal((await api(advisor, 'POST', '/preview', body([mand]))).status, 409);

    const approved = await api(coordinator, 'POST', `/${created.body._id}/decision`, { status: 'approved', note: 'Bachelor companions confirmed.' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const choose = await api(student, 'POST', `/${created.body._id}/settlement-choice`, { option: 'defer_to_installment' });
    assert.equal(choose.status, 200, JSON.stringify(choose.body));
    const deferred = await api(student, 'POST', `/${created.body._id}/deferred-confirmation`);
    assert.equal(deferred.status, 200, JSON.stringify(deferred.body));

    const after = await Schedule.findById(schedule._id).lean();
    const live = after.items.filter((i) => i.state !== 'revoked');
    assert.deepEqual(live.map((i) => i.courseCode).sort(), [c1.code, mand.code, proj.code, h1.code, h2.code].sort(), 'the mandatory course is not duplicated');
    assert.equal(String(live.find((i) => i.courseCode === mand.code).extraHoursRequest), created.body._id);
    assert.equal(after.credit.approvedExtraHours, 14, 'the paid hours include the in-draft mandatory course');
    assert.ok(after.credit.selectedHours <= 24 + after.credit.approvedExtraHours, 'nothing is left uncovered for Req 79');
  });
  await t.test('history and filters expose paid, deferred, failed, cancelled and refunded statuses without implementing settlement', async () => {
    for (const status of ['paid', 'deferred_to_next_installment', 'failed', 'cancelled', 'refunded']) {
      await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { 'settlement.option': 'pay_now', 'settlement.status': status }, $push: { history: { from: 'awaiting_payment_choice', to: status, at: new Date(), note: 'Test fixture simulating the settlement package' } } });
      const result = await api(main.student, 'GET', `/${request._id}`);
      assert.equal(result.body.settlement.status, status); assert.equal(result.body.history.at(-1).to, status);
      assert.equal((await api(coordinator, 'GET', `?settlementOption=pay_now&settlementStatus=${status}`)).body.total, 1);
      assert.equal((await api(advisor, 'POST', `/${request._id}/withdraw`)).status, 409);
    }
  });
});
