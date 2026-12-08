export interface PublicColumn {
  table: string;
  column: string;
}

/** Extract model table/column names from Prisma source without evaluating configuration. */
export function expectedPublicColumns(schema: string): PublicColumn[] {
  const modelBlocks = [
    ...schema.matchAll(/^[ \t]*model\s+(\w+)\s*\{([\s\S]*?)^[ \t]*\}/gm),
  ];
  const modelNames = new Set(modelBlocks.map((match) => match[1]));
  const enumNames = new Set(
    [...schema.matchAll(/^[ \t]*enum\s+(\w+)\s*\{/gm)].map((match) => match[1]),
  );
  const scalarNames = new Set([
    'String',
    'Boolean',
    'Int',
    'BigInt',
    'Float',
    'Decimal',
    'DateTime',
    'Json',
    'Bytes',
  ]);
  const columns: PublicColumn[] = [];

  for (const [, modelName, body] of modelBlocks) {
    const table = /^\s*@@map\("([^"]+)"\)/m.exec(body)?.[1] || modelName;
    for (const line of body.split('\n')) {
      const field = /^\s*(\w+)\s+([\w]+)(?:[?!])?(?:\[\])?\s*(.*)$/.exec(line);
      if (!field) continue;
      const [, fieldName, typeName, attributes] = field;
      if (modelNames.has(typeName)) continue;
      if (!scalarNames.has(typeName) && !enumNames.has(typeName)) continue;
      const column = /@map\("([^"]+)"\)/.exec(attributes)?.[1] || fieldName;
      columns.push({ table, column });
    }
  }
  return columns.sort((a, b) =>
    `${a.table}.${a.column}`.localeCompare(`${b.table}.${b.column}`),
  );
}

export function comparePublicColumns(
  expected: readonly PublicColumn[],
  actual: readonly PublicColumn[],
) {
  const key = ({ table, column }: PublicColumn) => `${table}.${column}`;
  const expectedByKey = new Map(expected.map((item) => [key(item), item]));
  const actualByKey = new Map(
    actual
      .filter((item) => item.table !== '_prisma_migrations')
      .map((item) => [key(item), item]),
  );
  const missingColumns = [...expectedByKey]
    .filter(([name]) => !actualByKey.has(name))
    .map(([, item]) => item);
  const unexpectedColumns = [...actualByKey]
    .filter(([name]) => !expectedByKey.has(name))
    .map(([, item]) => item);
  const expectedTables = new Set(expected.map((item) => item.table));
  const actualTables = new Set(
    [...actualByKey.values()].map((item) => item.table),
  );
  return {
    missingTables: [...expectedTables]
      .filter((table) => !actualTables.has(table))
      .sort(),
    unexpectedTables: [...actualTables]
      .filter((table) => !expectedTables.has(table))
      .sort(),
    missingColumns,
    unexpectedColumns,
  };
}
