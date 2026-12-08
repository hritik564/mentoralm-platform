export interface ConstraintInventoryEntry {
  tableName: string;
  constraintName: string;
  constraintType: string;
  definition: string;
  /** Server-deparsed expression from pg_get_expr(conbin, conrelid, true). */
  expression: string | null;
  validated: boolean;
  deferrable: boolean;
  initiallyDeferred: boolean;
  noInherit: boolean;
}

export interface ConstraintInventoryComparison {
  equivalent: boolean;
  deparserDisplayDifferences: number;
  differences: Array<{
    key: string;
    reason:
      | 'duplicate_source_constraint'
      | 'duplicate_restore_constraint'
      | 'missing_from_restore'
      | 'unexpected_in_restore'
      | 'constraint_type_changed'
      | 'check_expression_changed'
      | 'constraint_definition_changed'
      | 'constraint_validation_changed';
  }>;
}

/**
 * Compare constraint structure without relying on pg_get_constraintdef's
 * presentation parentheses for CHECK expressions. Compare their server-
 * deparsed expression instead; keep all other structural attributes exact.
 */
export function compareConstraintInventories(
  source: readonly ConstraintInventoryEntry[],
  restored: readonly ConstraintInventoryEntry[],
): ConstraintInventoryComparison {
  const keyOf = (entry: ConstraintInventoryEntry) =>
    `${entry.tableName}\0${entry.constraintName}`;
  const differences: ConstraintInventoryComparison['differences'] = [];
  const sourceByKey = new Map<string, ConstraintInventoryEntry>();
  const restoredByKey = new Map<string, ConstraintInventoryEntry>();

  for (const entry of source) {
    const key = keyOf(entry);
    if (sourceByKey.has(key)) {
      differences.push({ key, reason: 'duplicate_source_constraint' });
    } else {
      sourceByKey.set(key, entry);
    }
  }
  for (const entry of restored) {
    const key = keyOf(entry);
    if (restoredByKey.has(key)) {
      differences.push({ key, reason: 'duplicate_restore_constraint' });
    } else {
      restoredByKey.set(key, entry);
    }
  }

  let deparserDisplayDifferences = 0;
  for (const [key, before] of sourceByKey) {
    const after = restoredByKey.get(key);
    if (!after) {
      differences.push({ key, reason: 'missing_from_restore' });
      continue;
    }
    if (before.constraintType !== after.constraintType) {
      differences.push({ key, reason: 'constraint_type_changed' });
      continue;
    }
    if (
      before.validated !== after.validated ||
      before.deferrable !== after.deferrable ||
      before.initiallyDeferred !== after.initiallyDeferred ||
      before.noInherit !== after.noInherit
    ) {
      differences.push({ key, reason: 'constraint_validation_changed' });
    }
    if (before.constraintType === 'c') {
      if (before.expression !== after.expression) {
        differences.push({ key, reason: 'check_expression_changed' });
      } else if (before.definition !== after.definition) {
        deparserDisplayDifferences += 1;
      }
    } else if (before.definition !== after.definition) {
      differences.push({ key, reason: 'constraint_definition_changed' });
    }
  }
  for (const key of restoredByKey.keys()) {
    if (!sourceByKey.has(key)) {
      differences.push({ key, reason: 'unexpected_in_restore' });
    }
  }

  return {
    equivalent: differences.length === 0,
    deparserDisplayDifferences,
    differences,
  };
}
