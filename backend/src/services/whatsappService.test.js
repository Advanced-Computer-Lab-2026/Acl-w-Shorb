import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AcademicTerm, ExitExamRequest, Notification, Schedule, ScheduleActivity, SlotChangeRequest, Student, SwapRequest, User, WhatsAppConnection } from '../models/index.js';
import { chatWithCompassTools, toolsForRole } from './whatsappChat.js';
import { classesForDay, nextClass, replyToWhatsApp, upcomingClasses } from './whatsappService.js';

import { lookupCompassSummary, recentNotifications } from './whatsappData.js';

const term = {
  _id: 'active-term',
  timezone: 'Africa/Cairo',
  teachingStart: new Date('2026-10-01T00:00:00Z'),
  teachingEnd: new Date('2026-11-05T00:00:00Z'),
};

function classItem(courseCode, day, startMinute, state) {
  return {
    courseCode,
    state,
    sections: { lecture: { groupNumber: 1, meetings: [{ day, startMinute, endMinute: startMinute + 90, room: 'H1' }] } },
  };
}

test('next class follows Cairo wall time across a daylight saving change', () => {
  const schedule = { items: [classItem('CSEN 101', 'THU', 600)] };
  assert.equal(nextClass(schedule, term, new Date('2026-10-24T08:00:00Z')).start.toISOString(), '2026-10-29T07:00:00.000Z');
  assert.equal(nextClass(schedule, term, new Date('2026-10-30T08:00:00Z')).start.toISOString(), '2026-11-05T08:00:00.000Z');
  assert.equal(nextClass(schedule, term, new Date('2026-11-05T08:00:01Z')), null);
});

test('next class uses the first teaching week and ignores revoked courses', () => {
  const schedule = { items: [classItem('CSEN 102', 'THU', 540, 'revoked'), classItem('CSEN 101', 'THU', 600)] };
  const next = nextClass(schedule, term, new Date('2026-09-20T12:00:00Z'));
  assert.equal(next.summary, 'CSEN 101 Lecture');
  assert.equal(next.start.toISOString(), '2026-10-01T07:00:00.000Z');
  assert.equal(next.room, 'H1');
});

test('day schedules use the campus date, include earlier classes, and stop at the end of term', () => {
  const schedule = { items: [classItem('CSEN 102', 'THU', 660), classItem('CSEN 101', 'THU', 600)] };
  const eveningInCairo = new Date('2026-11-05T16:00:00Z');
  const beforeLocalMidnight = new Date('2026-11-04T21:00:00Z');
  const afterLocalMidnight = new Date('2026-11-04T22:00:00Z');

  assert.deepEqual(classesForDay(schedule, term, 0, beforeLocalMidnight), []);
  assert.deepEqual(classesForDay(schedule, term, 1, beforeLocalMidnight), classesForDay(schedule, term, 0, afterLocalMidnight));
  assert.deepEqual(classesForDay(schedule, term, 0, eveningInCairo).map((event) => event.summary), ['CSEN 101 Lecture', 'CSEN 102 Lecture']);
  assert.deepEqual(classesForDay(schedule, term, 0, new Date('2026-11-12T10:00:00Z')), []);
});

test('upcoming classes skip started classes, cross Cairo daylight saving time, and stop after three', () => {
  const schedule = { items: [
    classItem('PAST', 'THU', 480), classItem('LATER', 'THU', 600),
    classItem('SAT', 'SAT', 600), classItem('SUN', 'SUN', 600), classItem('MON', 'MON', 600),
  ] };
  const now = new Date('2026-10-29T06:00:00Z');
  const classes = upcomingClasses(schedule, term, now);
  assert.deepEqual(classes.map(({ summary }) => summary), ['LATER Lecture', 'SAT Lecture', 'SUN Lecture']);
  assert.deepEqual(classes.map(({ start }) => start.toISOString()), [
    '2026-10-29T07:00:00.000Z', '2026-10-31T08:00:00.000Z', '2026-11-01T08:00:00.000Z',
  ]);
  assert.deepEqual(upcomingClasses(schedule, term, new Date('2026-11-05T09:00:00Z')), []);
});


const now = new Date('2026-10-15T06:00:00Z');
const toolCall = (name, args = {}) => ({ function: { name, arguments: args } });

function model(t, respond, topics) {
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    const input = JSON.parse(options.body);
    const message = topics && input.format?.properties.topics
      ? { content: JSON.stringify({ topics, reply: '' }) }
      : await respond(input, url);
    return Response.json({ message });
  });
}

function linkedStudent(t) {
  const state = { connection: { _id: 'student', linkMessageId: 'link' },
    user: { _id: 'student', isActive: true, role: 'student', studentType: 'advising', workflow: { term: term._id } } };
  t.mock.method(WhatsAppConnection, 'findOne', ({ senderId }) => ({
    lean: async () => senderId === 'phone:student' ? state.connection : null,
  }));
  t.mock.method(User, 'findById', () => ({ select: async () => state.user }));
  return state;
}

function listQuery(records, checks = {}) {
  return {
    sort(value) { checks.sort?.(value); return this; },
    limit(value) { checks.limit?.(value); return this; },
    select(value) { checks.select?.(value); return this; },
    populate() { return this; },
    lean: async () => records,
  };
}

function storeSchedule(t, schedule) {
  t.mock.method(AcademicTerm, 'findById', () => ({ lean: async () => term }));
  return t.mock.method(Schedule, 'findOne', () => ({
    ...listQuery(schedule), then(resolve) { resolve(schedule); },
  }));
}

function ask(text, onDelivered, time = now, from = 'student') {
  return replyToWhatsApp({ from, text: { body: text } }, time, onDelivered);
}

test('casual messages and capability questions are generated by Ollama', async (t) => {
  linkedStudent(t);
  const schedule = t.mock.method(Schedule, 'findOne', () => assert.fail('Unexpected schedule lookup'));
  const phrases = ['Yo twin', 'What can you do?', 'Explain recursion'];
  const fetch = model(t, ({ messages, tools, format }) => {
    assert.equal(tools, undefined);
    assert.equal(format, undefined);
    assert.match(messages[0].content, /general-purpose chatbot/);
    return { content: 'Generated reply to ' + messages.at(-1).content };
  }, ['chat']);
  for (const phrase of phrases) assert.equal(await ask(phrase), 'Generated reply to ' + phrase);
  assert.equal(fetch.mock.callCount(), 6);
  assert.equal(schedule.mock.callCount(), 0);
});

test('native tool results reach Ollama and the generated reply answers only the location', async (t) => {
  linkedStudent(t);
  const schedule = storeSchedule(t, { state: 'ready_for_review', items: [classItem('CSEN 101', 'THU', 600), classItem('MATH 101', 'THU', 720)] });
  model(t, ({ messages }) => {
    const last = messages.at(-1);
    if (last.role === 'user') return { tool_calls: [toolCall('get_timetable', { view: 'next' })] };
    assert.equal(last.tool_name, 'get_timetable');
    assert.deepEqual(JSON.parse(last.content), {
      scheduleStatus: 'ready_for_review', provisional: true, timeZone: 'Africa/Cairo',
      classes: [{ subject: 'CSEN 101 Lecture', date: '2026-10-15', time: '10:00 am', room: 'H1' }],
    });
    return { content: 'H1, according to your schedule for review.' };
  }, ['classes']);
  assert.equal(await ask('Where do I go for my next class?'), 'H1, according to your schedule for review.');
  assert.deepEqual(schedule.mock.calls[0].arguments[0], {
    student: 'student', term: term._id, kind: 'advising', state: { $in: ['ready_for_review', 'processed'] },
  });
});

test('unknown, unauthorized, malformed and cross-account calls never reach a lookup', async (t) => {
  const runTool = t.mock.fn();
  model(t, ({ messages }) => {
    if (messages.at(-1).role === 'user') return { tool_calls: [
      toolCall('get_account_counts'), toolCall('invented'), toolCall('get_notifications', { recipient: 'other' }),
      toolCall('get_timetable', { view: 'day', date: '2026-02-30' }),
    ] };
    for (const result of messages.filter(({ role }) => role === 'tool')) {
      assert.deepEqual(JSON.parse(result.content), { status: 'invalid_or_unavailable_lookup' });
    }
    return { content: 'I can help with your own account.' };
  }, ['classes', 'notifications']);
  assert.equal(await chatWithCompassTools('Show their records', { role: 'student', now, runTool }), 'I can help with your own account.');
  assert.equal(runTool.mock.callCount(), 0);
  assert.deepEqual(toolsForRole(), []);
  assert.ok(toolsForRole('advisor').some(({ function: { name } }) => name === 'get_advisor_summary'));
  assert.ok(!toolsForRole('advisor').some(({ function: { name } }) => name === 'get_timetable'));
  assert.ok(toolsForRole('administrator').some(({ function: { name } }) => name === 'get_account_counts'));
});

test('structured lookup recovery still validates arguments and sends tool results back to Ollama', async (t) => {
  const runTool = t.mock.fn(async () => ({ requests: [{ status: 'approved' }] }));
  model(t, ({ messages, format }) => {
    if (format?.properties.calls) {
      return { content: JSON.stringify({ calls: [{ name: 'get_my_requests', arguments: { type: 'exit_exam' } }] }) };
    }
    if (messages.at(-1).role === 'user') return { content: 'I need to look that up.' };
    assert.equal(messages.at(-1).tool_name, 'get_my_requests');
    assert.equal(JSON.parse(messages.at(-1).content).requests[0].status, 'approved');
    return { content: 'Your exit exam was approved.' };
  }, ['requests']);
  assert.equal(await chatWithCompassTools('Was my exit exam approved?', { now, role: 'student', runTool }), 'Your exit exam was approved.');
  assert.deepEqual(runTool.mock.calls[0].arguments, ['get_my_requests', { type: 'exit_exam' }]);
});

test('JSON copied from a tool result is regenerated as conversational text', async (t) => {
  const runTool = t.mock.fn(async () => ({ notifications: [{ title: 'Library opening' }] }));
  model(t, ({ messages }) => {
    if (messages.at(-1).role === 'user') return { tool_calls: [toolCall('get_notifications')] };
    if (messages[0].content.includes('No JSON or code blocks.')) return { content: 'There’s an update about the library opening.' };
    return { content: messages.at(-1).content };
  }, ['notifications']);
  assert.equal(await chatWithCompassTools('Any notifications?', { now, role: 'student', runTool }), 'There’s an update about the library opening.');
  assert.equal(runTool.mock.callCount(), 1);
});

test('a request for one profile field cannot expand into the whole profile', async (t) => {
  const runTool = t.mock.fn();
  model(t, ({ messages }) => {
    if (messages.at(-1).role === 'user') return { tool_calls: [toolCall('get_my_profile', { fields: ['all'] })] };
    assert.equal(JSON.parse(messages.at(-1).content).status, 'invalid_or_unavailable_lookup');
    return { content: 'I couldn’t retrieve that field.' };
  }, ['profile']);
  await chatWithCompassTools('What is my student ID?', { now, role: 'student', runTool });
  assert.equal(runTool.mock.callCount(), 0);
});

test('a model-selected room follow-up uses the next class only if the native call is skipped', async (t) => {
  const runTool = t.mock.fn(async () => ({ classes: [{ room: 'B-713' }] }));
  model(t, ({ messages, format }) => {
    if (format?.properties.topics) {
      const context = JSON.parse(messages.at(-1).content);
      assert.match(messages[0].content, /last delivered answer used the classes topic/);
      assert.equal(context.current, 'Where is it?');
      return { content: JSON.stringify({ topics: ['classes', 'courses'], class_view: 'next', class_detail: 'room' }) };
    }
    if (messages.at(-1).role === 'user') return { content: 'I should check.' };
    return { content: 'Room B-713.' };
  });
  const reply = await chatWithCompassTools('Where is it?', { now, role: 'student', lastLookup: 'get_timetable', runTool });
  assert.equal(reply, 'Room B-713.');
  assert.deepEqual(runTool.mock.calls[0].arguments, ['get_timetable', { view: 'next', detail: 'room' }]);
});

test('only delivered messages enter memory, capped at four exchanges and scoped to the link', async (t) => {
  const state = linkedStudent(t);
  const received = [];
  model(t, ({ messages }) => {
    received.push(messages.slice(1, -1).map(({ content }) => content));
    return { content: 'Reply ' + messages.at(-1).content };
  }, ['chat']);
  const send = async (text, time = now, from) => {
    const callbacks = [];
    await ask(text, (callback) => callbacks.push(callback), time, from);
    await Promise.all(callbacks.map((callback) => callback()));
  };
  await ask('Undelivered');
  for (let i = 0; i < 5; i++) await send('Turn ' + i);
  await ask('Where is it?');
  assert.deepEqual(received[1], []);
  assert.deepEqual(received.at(-1), [1, 2, 3, 4].flatMap((i) => ['Turn ' + i, 'Reply Turn ' + i]));
  await ask('Other sender', undefined, now, 'someone-else');
  assert.deepEqual(received.at(-1), []);
  const afterExpiry = new Date(now.getTime() + 15 * 60_000);
  await send('Fresh turn', afterExpiry);
  assert.deepEqual(received.at(-1), []);
  state.connection = { ...state.connection, linkMessageId: 'different-link' };
  await ask('After relink', undefined, afterExpiry);
  assert.deepEqual(received.at(-1), []);
});

test('an account relinked during generation cannot read the previous account records', async (t) => {
  const state = linkedStudent(t);
  const read = t.mock.method(Notification, 'find', () => assert.fail('Unexpected lookup'));
  model(t, ({ messages }) => {
    if (messages.at(-1).role === 'user') {
      state.connection = { ...state.connection, linkMessageId: 'other-link' };
      return { tool_calls: [toolCall('get_notifications')] };
    }
    assert.equal(JSON.parse(messages.at(-1).content).status, 'account_unavailable');
    return { content: 'Please check your account link.' };
  }, ['notifications']);
  assert.equal(await ask('Read my notifications'), 'Please check your account link.');
  assert.equal(read.mock.callCount(), 0);
});

test('notifications filter read state before applying the ten-item cap', async (t) => {
  const user = { _id: 'owner' };
  const readAt = new Date();
  const seed = { title: 'Notification', message: 'Preview', createdAt: now };
  const limits = [];
  const find = t.mock.method(Notification, 'find', () => listQuery([{ ...seed, readAt }], { limit: (limit) => limits.push(limit) }));
  await recentNotifications(user);
  const read = await recentNotifications(user, { status: 'read' });
  await recentNotifications(user, { status: 'all', latest: true });
  assert.deepEqual(find.mock.calls.map(({ arguments: [scope] }) => scope), [
    { recipient: 'owner', readAt: null }, { recipient: 'owner', readAt: { $type: 'date' } }, { recipient: 'owner' },
  ]);
  assert.deepEqual(limits, [10, 10, 1]);
  assert.deepEqual(read.notifications[0], { title: 'Notification', preview: 'Preview', date: '15 Oct 2026', read: true });
});

test('recaps send just the next class and unread notification titles to the model', async (t) => {
  linkedStudent(t);
  storeSchedule(t, { state: 'processed', items: [classItem('CSEN 101', 'THU', 600)] });
  t.mock.method(Notification, 'find', (scope) => {
    assert.deepEqual(scope, { recipient: 'student', readAt: null });
    return listQuery([{ title: 'Room change', createdAt: now }], { limit: (limit) => assert.equal(limit, 10) });
  });
  model(t, ({ messages }) => {
    if (messages.at(-1).role === 'user') return { tool_calls: [toolCall('get_recap')] };
    const result = JSON.parse(messages.at(-1).content);
    assert.equal(result.nextClass.classes[0].subject, 'CSEN 101 Lecture');
    assert.deepEqual(result.notifications, [{ title: 'Room change', date: '15 Oct 2026' }]);
    return { content: 'CSEN 101 is next. You also have a room-change notice.' };
  }, ['recap']);
  assert.match(await ask('Anything I should know?'), /room-change notice/);
});

test('profiles project only requested fields, and the full profile excludes grades and payment data', async (t) => {
  const { user } = linkedStudent(t);
  const selections = [];
  const profile = { fullName: 'Synthetic Student', gpa: 4, email: 'synthetic@example.test',
    assignedAdvisor: { fullName: 'Advisor', email: 'advisor@example.test' } };
  t.mock.method(Student, 'findById', (id) => {
    assert.equal(id, user._id);
    return listQuery(profile, { select: (projection) => selections.push(projection) });
  });
  const single = await lookupCompassSummary('get_my_profile', { fields: ['name'] }, user, now);
  assert.deepEqual(single, { name: 'Synthetic Student' });
  const all = await lookupCompassSummary('get_my_profile', { fields: ['all'] }, user, now);
  assert.equal(all.advisor.email, 'advisor@example.test');
  assert.equal(all.gpa, undefined);
  assert.equal(selections[0], 'fullName');
  assert.ok(selections.every((projection) => !/gpa|password|payment/.test(projection)));
});

test('course and request results respect ownership, schedule visibility and decision status', async (t) => {
  const { user } = linkedStudent(t);
  const schedule = storeSchedule(t, { state: 'processed', items: [
    { courseCode: 'CSEN 101', course: { name: 'Computing' } },
    { courseCode: 'CSEN 202', state: 'revoked' },
  ] });
  const courses = await lookupCompassSummary('get_current_courses', {}, user, now);
  assert.deepEqual(courses.courses, [{ code: 'CSEN 101', name: 'Computing' }]);
  assert.equal(schedule.mock.calls[0].arguments[0].student, user._id);
  const requests = t.mock.method(ExitExamRequest, 'find', () => listQuery([
    { _id: 'private-id', courseCode: 'CSEN 101', decision: { status: 'approved', decidedAt: now }, createdAt: now },
  ]));
  const result = await lookupCompassSummary('get_my_requests', { type: 'exit_exam' }, user, now);
  assert.deepEqual(result.requests, [{ type: 'exit_exam', status: 'approved', course: 'CSEN 101', createdAt: now, decidedAt: now }]);
  assert.deepEqual(requests.mock.calls[0].arguments[0], { student: user._id });
  const swap = t.mock.method(SwapRequest, 'find', () => assert.fail('Advising students cannot query swaps'));
  await lookupCompassSummary('get_my_requests', { type: 'swap' }, user, now);
  assert.equal(swap.mock.callCount(), 0);
});

test('upcoming deadlines are scoped to the requested kind and have elapsed entries removed', async (t) => {
  t.mock.method(AcademicTerm, 'find', () => listQuery([{
    name: 'Winter', timezone: 'Africa/Cairo', termEnd: new Date('2026-12-10T00:00:00Z'),
    advisingDeadline: new Date('2026-10-14T06:00:00Z'), swapDeadline: new Date('2026-10-16T06:00:00Z'),
  }]));
  const result = await lookupCompassSummary('get_academic_dates', { kind: 'deadlines' }, {}, now);
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].label, /Schedule swap/);
  assert.match(result.events[0].when, /16 Oct 2026/);
});

test('a close-deadlines question uses the deadlines lookup even after a lecture conversation', async (t) => {
  const runTool = t.mock.fn(async () => ({ kind: 'deadlines', daysAhead: 7, events: [] }));
  model(t, ({ messages, format }) => {
    if (format?.properties.topics) {
      assert.equal(JSON.parse(messages.at(-1).content).current, 'are there any close deadlines?');
      return { content: JSON.stringify({ topics: ['classes'], class_view: 'next', class_detail: 'room',
        deadline_kind: 'deadlines', deadline_horizon: 'near' }) };
    }
    assert.equal(messages.at(-1).tool_name, 'get_academic_dates');
    assert.ok(!messages.some(({ content }) => content.includes('Discrete Math')));
    return { content: 'No deadlines in the next seven days.' };
  });
  const reply = await chatWithCompassTools('are there any close deadlines?', {
    now, role: 'student', lastLookup: 'get_timetable', runTool, history: [
      { role: 'user', content: 'Where is my lecture?' },
      { role: 'assistant', content: 'Discrete Math is in H55.' },
    ],
  });
  assert.equal(reply, 'No deadlines in the next seven days.');
  assert.deepEqual(runTool.mock.calls.map(({ arguments: args }) => args), [['get_academic_dates', { kind: 'deadlines', horizon: 'near' }]]);
});

test('request closing dates come from upcoming swap and advising cutoffs within the requested window', async (t) => {
  t.mock.method(AcademicTerm, 'find', () => listQuery([{
    name: 'Winter', timezone: 'Africa/Cairo', termEnd: new Date('2026-12-10T00:00:00Z'),
    advisingDeadline: new Date('2026-10-18T06:00:00Z'), swapDeadline: new Date('2026-10-24T06:00:00Z'),
    installment: { label: 'Installment', dueDate: new Date('2026-10-17T00:00:00Z') },
  }]));
  const near = await lookupCompassSummary('get_academic_dates', { kind: 'request_closing', horizon: 'near' }, {}, now);
  assert.equal(near.daysAhead, 7);
  assert.deepEqual(near.events.map(({ label }) => label), ['Advising and slot-change request deadline']);
  const upcoming = await lookupCompassSummary('get_academic_dates', { kind: 'request_closing' }, {}, now);
  assert.deepEqual(upcoming.events.map(({ label }) => label), ['Advising and slot-change request deadline', 'Schedule swap (switch) deadline']);
});

test('change checks advance the cursor only after delivery', async (t) => {
  linkedStudent(t);
  t.mock.method(Notification, 'find', () => listQuery([]));
  t.mock.method(ScheduleActivity, 'find', () => listQuery([]));
  t.mock.method(Schedule, 'findOne', () => listQuery(null));
  const update = t.mock.method(WhatsAppConnection, 'updateOne', async () => {});
  model(t, ({ messages }) => messages.at(-1).role === 'user'
    ? { tool_calls: [toolCall('get_recent_changes')] } : { content: 'Nothing has changed.' }, ['changes']);
  const callbacks = [];
  await ask('Anything change?', (callback) => callbacks.push(callback));
  assert.equal(update.mock.callCount(), 0);
  await callbacks[0]();
  assert.deepEqual(update.mock.calls[0].arguments[1], { $max: { changesCheckedAt: now } });
});

test('Ollama downtime uses the configured operational notice and saves no history', async (t) => {
  linkedStudent(t);
  const previous = process.env.WHATSAPP_CHAT_UNAVAILABLE_MESSAGE;
  process.env.WHATSAPP_CHAT_UNAVAILABLE_MESSAGE = 'Demo is paused.';
  t.after(() => {
    if (previous === undefined) delete process.env.WHATSAPP_CHAT_UNAVAILABLE_MESSAGE;
    else process.env.WHATSAPP_CHAT_UNAVAILABLE_MESSAGE = previous;
  });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Connection refused'); });
  assert.equal(await ask('Yo twin', () => assert.fail('Should not save fallback as a chat reply')), 'Demo is paused.');
});
