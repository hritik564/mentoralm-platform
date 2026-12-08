import assert from 'node:assert/strict';
import test from 'node:test';
import { phase1Availability } from '../src/lib/admin/phase1-deadline';

test('recording/PDF deadline starts at actual completion and is independent per resource', () => {
  const completed = new Date('2030-01-01T10:00:00.000Z');
  const now = new Date('2030-01-02T10:00:00.000Z');
  assert.deepEqual(phase1Availability(null, false, now), {
    state: 'NOT_STARTED',
    dueAt: null,
  });
  assert.deepEqual(phase1Availability(completed, false, now), {
    state: 'OVERDUE',
    dueAt: '2030-01-02T10:00:00.000Z',
  });
  assert.deepEqual(
    phase1Availability(completed, false, new Date('2030-01-02T09:59:59Z')),
    { state: 'PENDING', dueAt: '2030-01-02T10:00:00.000Z' },
  );
  assert.deepEqual(phase1Availability(completed, true, now), {
    state: 'AVAILABLE',
    dueAt: '2030-01-02T10:00:00.000Z',
  });
});
