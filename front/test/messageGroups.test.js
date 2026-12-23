import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayLabel, groupMessages } from '../src/service/messageGroups.js';

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const now = new Date(2026, 11, 23, 12);

test('days are named relative to today', () => {
  assert.equal(dayLabel(at(23, 0), now), 'Today');
  assert.equal(dayLabel(at(22, 23, 59), now), 'Yesterday');
  assert.equal(dayLabel(at(1, 9), now), 'Tuesday 1 December');
  assert.match(dayLabel(new Date(2025, 0, 5).toISOString(), now), /2025$/);
});

test('messages are grouped by person, closeness in time and day', () => {
  const grouped = groupMessages([
    { senderId: 'a', createdAt: at(22, 23, 59) },
    { senderId: 'a', createdAt: at(23, 0, 1) }, // close, but another day
    { senderId: 'a', createdAt: at(23, 0, 2) },
    { senderId: 'b', createdAt: at(23, 0, 3) },
    { senderId: 'b', createdAt: at(23, 9) }, // much later
  ], now);
  assert.deepEqual(grouped.map((m) => m.day), ['Yesterday', 'Today', null, null, null]);
  assert.deepEqual(grouped.map((m) => m.first), [true, true, false, true, true]);
  assert.deepEqual(grouped.map((m) => m.last), [true, false, true, true, true]);
  assert.deepEqual(groupMessages([], now), []);
});
