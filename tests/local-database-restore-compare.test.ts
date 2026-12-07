import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareConstraintInventories,
  type ConstraintInventoryEntry,
} from '../scripts/local-database/restore-compare-core';

const check = (
  changes: Partial<ConstraintInventoryEntry> = {},
): ConstraintInventoryEntry => ({
  tableName: '"Assignment"',
  constraintName: 'assignment_file_policy',
  constraintType: 'c',
  definition: 'CHECK ((("maxFiles" >= 0) AND ("maxFiles" <= 5)))',
  expression: '"maxFiles" >= 0 AND "maxFiles" <= 5',
  validated: true,
  deferrable: false,
  initiallyDeferred: false,
  noInherit: false,
  ...changes,
});

test('equivalent CHECK expressions tolerate deparser-only parentheses', () => {
  const result = compareConstraintInventories(
    [check()],
    [
      check({
        definition: 'CHECK ((("maxFiles" >= 0) AND ("maxFiles" <= 5)))',
      }),
    ],
  );

  assert.equal(result.equivalent, true);
  assert.equal(result.deparserDisplayDifferences, 0);

  const deparserOnly = compareConstraintInventories(
    [check({ definition: 'CHECK (((a >= 0) AND (a <= 5)))' })],
    [check({ definition: 'CHECK ((a >= 0 AND a <= 5))' })],
  );
  assert.equal(deparserOnly.equivalent, true);
  assert.equal(deparserOnly.deparserDisplayDifferences, 1);
});

test('changed CHECK expression fails structural comparison', () => {
  const result = compareConstraintInventories(
    [check()],
    [check({ expression: '"maxFiles" >= 0 AND "maxFiles" < 5' })],
  );

  assert.equal(result.equivalent, false);
  assert.deepEqual(result.differences, [
    {
      key: '"Assignment"\0assignment_file_policy',
      reason: 'check_expression_changed',
    },
  ]);
});

test('missing, unexpected and non-CHECK constraint changes fail', () => {
  assert.equal(compareConstraintInventories([check()], []).equivalent, false);
  assert.equal(compareConstraintInventories([], [check()]).equivalent, false);
  assert.equal(
    compareConstraintInventories(
      [check({ constraintType: 'f' })],
      [
        check({
          constraintType: 'f',
          definition: 'FOREIGN KEY (x) REFERENCES y',
        }),
      ],
    ).equivalent,
    false,
  );
});

test('constraint validation and deferrability remain structural', () => {
  const result = compareConstraintInventories(
    [check()],
    [check({ validated: false, deferrable: true })],
  );

  assert.equal(result.equivalent, false);
  assert.deepEqual(result.differences, [
    {
      key: '"Assignment"\0assignment_file_policy',
      reason: 'constraint_validation_changed',
    },
  ]);
});
