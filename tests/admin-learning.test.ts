import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  learningRecordingGroup,
  learningSessionGroup,
} from '../src/lib/admin/learning';

const now = new Date('2026-11-17T13:45:00.000Z');

test('Class groups follow the Batch timezone calendar day regardless of whether a class has ended', () => {
  for (const [starts, ends] of [
    ['2026-11-17T00:00:00.000Z', '2026-11-17T01:00:00.000Z'],
    ['2026-11-17T12:00:00.000Z', '2026-11-17T13:00:00.000Z'],
    ['2026-11-17T18:00:00.000Z', '2026-11-17T19:00:00.000Z'],
    ['2026-11-17T23:59:59.999Z', '2026-11-18T01:00:00.000Z'],
    ['2026-11-18T01:30:00.000+05:30', '2026-11-18T02:30:00.000+05:30'],
  ]) {
    assert.equal(
      learningSessionGroup({ starts, ends, timezone: 'UTC' }, now),
      'Today',
    );
  }
});

test('A class is grouped by its scheduled start date in the Batch timezone', () => {
  for (const [starts, ends] of [
    ['2026-11-16T23:00:00.000Z', '2026-11-17T01:00:00.000Z'],
    ['2026-11-16T23:00:00.000Z', '2026-11-17T14:00:00.000Z'],
    ['2026-11-16T23:00:00.000Z', '2026-11-18T01:00:00.000Z'],
  ]) {
    assert.equal(
      learningSessionGroup({ starts, ends, timezone: 'UTC' }, now),
      'Past',
    );
  }
});

test('Upcoming starts at the next local midnight and excludes the current day', () => {
  for (const [starts, ends] of [
    ['2026-11-18T00:00:00.000Z', '2026-11-18T01:00:00.000Z'],
    ['2026-11-20T20:00:00.000Z', '2026-11-20T21:00:00.000Z'],
  ]) {
    assert.equal(
      learningSessionGroup({ starts, ends, timezone: 'UTC' }, now),
      'Upcoming',
    );
  }
});

test('Past includes classes ending exactly at the current UTC midnight', () => {
  for (const [starts, ends] of [
    ['2026-11-16T22:00:00.000Z', '2026-11-17T00:00:00.000Z'],
    ['2026-11-16T20:00:00.000Z', '2026-11-16T21:00:00.000Z'],
    ['2026-11-17T01:00:00.000+05:30', '2026-11-17T02:00:00.000+05:30'],
  ]) {
    assert.equal(
      learningSessionGroup({ starts, ends, timezone: 'UTC' }, now),
      'Past',
    );
  }
});

test('Today follows the Batch timezone date independently from the viewer timezone', () => {
  assert.equal(
    learningSessionGroup(
      {
        starts: '2026-11-17T00:00:00.000Z',
        ends: '2026-11-17T01:00:00.000Z',
        timezone: 'Asia/Kolkata',
      },
      new Date('2026-11-17T02:00:00.000+05:30'),
    ),
    'Today',
  );
});

test('Held and cancelled classes remain Past regardless of their scheduled date', () => {
  const future = {
    starts: '2026-11-18T10:00:00.000Z',
    ends: '2026-11-18T11:00:00.000Z',
    timezone: 'UTC',
  };
  assert.equal(
    learningSessionGroup({ ...future, status: 'HELD' }, now),
    'Past',
  );
  assert.equal(
    learningSessionGroup({ ...future, status: 'CANCELLED' }, now),
    'Past',
  );
});

test('Overdue scheduled classes are shown in Past without being inferred as held', () => {
  assert.equal(
    learningSessionGroup(
      {
        starts: '2026-11-16T10:00:00.000Z',
        ends: '2026-11-16T11:00:00.000Z',
        timezone: 'UTC',
        status: 'SCHEDULED',
      },
      now,
    ),
    'Past',
  );
});

test('Today boundaries use the Batch timezone across UTC offsets and DST changes', () => {
  assert.equal(
    learningSessionGroup(
      {
        starts: '2026-11-17T18:00:00.000Z',
        ends: '2026-11-17T19:00:00.000Z',
        timezone: 'Asia/Kolkata',
      },
      now,
    ),
    'Today',
  );
  assert.equal(
    learningSessionGroup(
      {
        starts: '2026-03-08T05:30:00.000Z',
        ends: '2026-03-08T06:30:00.000Z',
        timezone: 'America/New_York',
      },
      new Date('2026-03-08T16:00:00.000Z'),
    ),
    'Today',
  );
});

test('Recording groups distinguish ready and published existing recordings', () => {
  assert.equal(
    learningRecordingGroup({ status: 'READY', cleanupPending: false }),
    'Needs Publishing',
  );
  assert.equal(
    learningRecordingGroup({ status: 'PUBLISHED', cleanupPending: false }),
    'Published',
  );
});

test('Missing, uploading, processing, failed and unknown recordings stay unavailable', () => {
  assert.equal(learningRecordingGroup(null), 'Processing / Unavailable');
  for (const status of ['UPLOADING', 'PROCESSING', 'FAILED', 'UNKNOWN']) {
    assert.equal(
      learningRecordingGroup({ status, cleanupPending: false }),
      'Processing / Unavailable',
    );
  }
});

test('Pending cleanup takes precedence over every recording lifecycle status', () => {
  for (const status of [
    'UPLOADING',
    'PROCESSING',
    'READY',
    'PUBLISHED',
    'FAILED',
  ]) {
    assert.equal(
      learningRecordingGroup({ status, cleanupPending: true }),
      'Processing / Unavailable',
    );
  }
});

test('Current Admin UI sample Student IDs use the current ST format', () => {
  const fixture = readFileSync('tests/helpers/admin-ui/data.ts', 'utf8');
  const samples = [...fixture.matchAll(/studentId: ['"]([^'"]+)['"]/g)].map(
    (match) => match[1],
  );
  assert.ok(samples.length > 0);
  for (const id of samples) assert.match(id, /^ST-\d{4}-\d{6}$/);
  assert.equal(fixture.includes(['MLM', 'STU', ''].join('-')), false);
});
