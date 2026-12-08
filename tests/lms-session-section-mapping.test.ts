import assert from 'node:assert/strict';
import test from 'node:test';
import { batchSessionBelongsToSection } from '../src/lib/lms/session-section-mapping';

test('scheduled BatchSession is shown only under its explicit curriculum Section', () => {
  assert.equal(
    batchSessionBelongsToSection('section-a', {
      sectionId: 'section-a',
      item: { type: 'LIVE_SESSION', sectionId: 'section-b' },
    }),
    true,
  );
  assert.equal(
    batchSessionBelongsToSection('section-b', {
      sectionId: 'section-a',
      item: { type: 'LIVE_SESSION', sectionId: 'section-b' },
    }),
    false,
  );
});

test('legacy sessions without Section FK map only through a LIVE_SESSION LearningItem', () => {
  assert.equal(
    batchSessionBelongsToSection('section-a', {
      sectionId: null,
      item: { type: 'LIVE_SESSION', sectionId: 'section-a' },
    }),
    true,
  );
  assert.equal(
    batchSessionBelongsToSection('section-a', {
      sectionId: null,
      item: { type: 'LESSON', sectionId: 'section-a' },
    }),
    false,
  );
  assert.equal(
    batchSessionBelongsToSection('section-a', { sectionId: null, item: null }),
    false,
  );
});
