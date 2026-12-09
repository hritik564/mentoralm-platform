import assert from 'node:assert/strict';
import test from 'node:test';
import {
  batchEligibility,
  currentBatch,
  currentBatchMessage,
  type LmsBatch,
} from '../src/lib/lms/batches';

const now = new Date('2026-12-09T12:00:00.000Z');
const eligible: LmsBatch = {
  name: 'Synthetic cohort',
  code: 'SYN-2026-A',
  status: 'ACTIVE',
  membershipStatus: 'ACTIVE',
  lmsAccessEnabled: true,
  joinedAt: '2026-12-01T00:00:00.000Z',
  leftAt: null,
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2026-12-20T00:00:00.000Z',
  scope: null,
  instructors: 0,
};

test('active eligible membership is the current Batch', () => {
  assert.equal(currentBatch([eligible], now), eligible);
  assert.equal(batchEligibility(eligible, now).state, 'ELIGIBLE_NOW');
});

test('inactive membership does not qualify even when the Batch is active', () => {
  const batch = { ...eligible, membershipStatus: 'INACTIVE' as const };
  assert.equal(currentBatch([batch], now), null);
  assert.equal(batchEligibility(batch, now).state, 'MEMBERSHIP_INACTIVE');
  assert.match(
    batchEligibility(batch, now).explanation,
    /membership.*inactive/i,
  );
});

test('future membership is not current before its joinedAt time', () => {
  const batch = { ...eligible, joinedAt: '2026-12-10T00:00:00.000Z' };
  assert.equal(currentBatch([batch], now), null);
  assert.equal(batchEligibility(batch, now).state, 'MEMBERSHIP_NOT_STARTED');
  assert.match(batchEligibility(batch, now).explanation, /starts on/i);
});

test('expired membership is not current after its leftAt time', () => {
  const batch = { ...eligible, leftAt: '2026-12-09T11:59:59.000Z' };
  assert.equal(currentBatch([batch], now), null);
  assert.equal(batchEligibility(batch, now).state, 'MEMBERSHIP_ENDED');
  assert.match(batchEligibility(batch, now).explanation, /ended on/i);
});

test('future and expired Batch windows explain why an active Batch is ineligible', () => {
  const futureBatch = { ...eligible, startsAt: '2026-12-10T00:00:00.000Z' };
  const expiredBatch = { ...eligible, endsAt: '2026-12-09T11:59:59.000Z' };
  assert.equal(currentBatch([futureBatch], now), null);
  assert.equal(batchEligibility(futureBatch, now).state, 'BATCH_NOT_STARTED');
  assert.equal(currentBatch([expiredBatch], now), null);
  assert.equal(batchEligibility(expiredBatch, now).state, 'BATCH_ENDED');
});

test('Batch activation and LMS access are separate eligibility gates', () => {
  const planned = { ...eligible, status: 'PLANNED' as const };
  const accessDisabled = { ...eligible, lmsAccessEnabled: false };
  assert.equal(batchEligibility(planned, now).state, 'BATCH_NOT_ACTIVE');
  assert.equal(
    batchEligibility(accessDisabled, now).state,
    'LMS_ACCESS_DISABLED',
  );
});

test('Batch end time remains inclusive while membership leftAt is exclusive', () => {
  const batchEndsNow = { ...eligible, endsAt: now.toISOString() };
  const membershipEndsNow = { ...eligible, leftAt: now.toISOString() };
  assert.equal(batchEligibility(batchEndsNow, now).state, 'ELIGIBLE_NOW');
  assert.equal(
    batchEligibility(membershipEndsNow, now).state,
    'MEMBERSHIP_ENDED',
  );
});

test('no-current-Batch explanation names the linked cohort and eligibility reason', () => {
  assert.equal(
    currentBatchMessage(
      [{ ...eligible, endsAt: '2026-12-01T00:00:00.000Z' }],
      now,
    ),
    'No linked Batch currently qualifies for active delivery. “Synthetic cohort”: This Batch ended on Dec 1, 2026.',
  );
  assert.equal(
    currentBatchMessage([], now),
    'No Batch membership is linked to this account.',
  );
});
