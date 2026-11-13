import test from 'node:test';
import assert from 'node:assert/strict';
import { hasPendingSlotRequest, meetingLabel, formatRequestDate } from './slotChanges.js';

test('pending requests block only the same schedule, item, and component', () => {
  const request = { scheduleId: 'schedule-1', scheduleItemId: 'item-1', componentType: 'lecture', status: 'pending' };
  assert.equal(hasPendingSlotRequest([request], 'schedule-1', 'item-1', 'lecture'), true);
  assert.equal(hasPendingSlotRequest([request], 'schedule-2', 'item-1', 'lecture'), false);
  assert.equal(hasPendingSlotRequest([request], 'schedule-1', 'item-2', 'lecture'), false);
  assert.equal(hasPendingSlotRequest([request], 'schedule-1', 'item-1', 'lab'), false);
  for (const status of ['approved', 'rejected', 'withdrawn']) {
    assert.equal(hasPendingSlotRequest([{ ...request, status }], 'schedule-1', 'item-1', 'lecture'), false);
  }
});

test('meeting-specific pending requests leave sibling meetings available; legacy requests block all', () => {
  const request = { scheduleId: 's', scheduleItemId: 'i', componentType: 'tutorial', status: 'pending', meetingId: 'meeting-1' };
  assert.equal(hasPendingSlotRequest([request], 's', 'i', 'tutorial', 'meeting-1'), true);
  assert.equal(hasPendingSlotRequest([request], 's', 'i', 'tutorial', 'meeting-2'), false);
  assert.equal(hasPendingSlotRequest([{ ...request, meetingId: null }], 's', 'i', 'tutorial', 'meeting-2'), true);
  assert.equal(hasPendingSlotRequest([{ ...request, status: 'withdrawn' }], 's', 'i', 'tutorial', 'meeting-1'), false);
});

test('meeting labels include actual day, time, and room for both API time formats', () => {
  assert.equal(meetingLabel({ day: 'SUN', startMinute: 495, endMinute: 585, room: 'C7.201' }), 'Sunday · 08:15–09:45 · C7.201');
  assert.equal(meetingLabel({ day: 'TUE', startTime: '10:00', endTime: '11:30' }), 'Tuesday · 10:00–11:30');
  assert.equal(meetingLabel({ day: 'SAT' }), 'Saturday · Time unavailable');
});

test('missing or malformed dates do not produce Invalid Date', () => {
  assert.equal(formatRequestDate(null), 'Date unavailable');
  assert.equal(formatRequestDate('bad date'), 'Date unavailable');
});
