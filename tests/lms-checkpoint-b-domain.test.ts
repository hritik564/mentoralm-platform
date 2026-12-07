import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sessionState } from '../src/lib/lms/presentation/session-state';

describe('Checkpoint B session presentation state', () => {
  it('marks held sessions completed without requiring a recording', () => {
    assert.equal(
      sessionState({
        schedules: [{ status: 'HELD' }],
        progress: { requiredItems: 1, completedItems: 0 },
      }),
      'COMPLETED',
    );
  });

  it('marks non-held scheduled sessions upcoming regardless of item completion', () => {
    assert.equal(
      sessionState({
        schedules: [{ status: 'SCHEDULED' }],
        progress: { requiredItems: 1, completedItems: 1 },
      }),
      'UPCOMING',
    );
  });

  it('uses actual required coursework completion for sessions without schedules', () => {
    assert.equal(
      sessionState({
        schedules: [],
        progress: { requiredItems: 2, completedItems: 2 },
      }),
      'COMPLETED',
    );
    assert.equal(
      sessionState({
        schedules: [],
        progress: { requiredItems: 0, completedItems: 0 },
      }),
      'UNSCHEDULED',
    );
  });
});
