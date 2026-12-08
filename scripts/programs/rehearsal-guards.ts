import { migrationManifest } from '../../src/lib/production/migrations';

export const programsRehearsalMigrations = [
  '20261203120000_guided_live_classes',
  '20261203160000_guided_school_batches',
  '20261203190000_school_registration',
] as const;
export const rehearsalConfirmation =
  'I_HAVE_VERIFIED_THIS_IS_AN_ISOLATED_NON_PRODUCTION_COPY';

export interface RehearsalTarget {
  projectId: string;
  branchId: string;
  productionProjectId: string;
  productionBranchId: string;
  preservedRecoveryBranchId: string;
  databaseName: string;
  connectionUrl: string;
  confirmation: string;
}

export interface NeonBranchIdentity {
  id?: unknown;
  project_id?: unknown;
  name?: unknown;
  primary?: unknown;
}

export interface NeonEndpointIdentity {
  branch_id?: unknown;
  host?: unknown;
}

export function parseRehearsalTarget(
  args: string[],
  env: Record<string, string | undefined>,
): RehearsalTarget {
  const values = new Map<string, string>();
  for (const arg of args) {
    const match = /^--([a-z-]+)=(.+)$/.exec(arg);
    if (
      !match ||
      values.has(match[1]) ||
      ![
        'project-id',
        'branch-id',
        'database-name',
        'confirm-isolated-copy',
      ].includes(match[1])
    )
      throw Error('Invalid rehearsal options.');
    values.set(match[1], match[2]);
  }
  const target = {
    projectId: values.get('project-id') || '',
    branchId: values.get('branch-id') || '',
    productionProjectId: env.NEON_PRODUCTION_PROJECT_ID || '',
    productionBranchId: env.NEON_PRODUCTION_BRANCH_ID || '',
    preservedRecoveryBranchId: env.NEON_PRESERVED_RECOVERY_BRANCH_ID || '',
    databaseName: values.get('database-name') || '',
    connectionUrl: env.PROGRAMS_REHEARSAL_DATABASE_URL || '',
    confirmation: values.get('confirm-isolated-copy') || '',
  };
  assertRehearsalTarget(target);
  return target;
}

export function assertRehearsalTarget(target: RehearsalTarget) {
  if (
    !/^[a-z0-9-]{4,100}$/.test(target.projectId) ||
    !/^br-[a-z0-9-]{4,100}$/.test(target.branchId) ||
    !/^[a-z0-9-]{4,100}$/.test(target.productionProjectId) ||
    !/^br-[a-z0-9-]{4,100}$/.test(target.productionBranchId) ||
    !/^br-[a-z0-9-]{4,100}$/.test(target.preservedRecoveryBranchId) ||
    !/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(target.databaseName) ||
    target.confirmation !== rehearsalConfirmation ||
    target.branchId === target.productionBranchId ||
    target.branchId === target.preservedRecoveryBranchId
  )
    throw Error('Explicit non-Production rehearsal target required.');
  let url: URL;
  try {
    url = new URL(target.connectionUrl);
  } catch {
    throw Error('Invalid rehearsal connection.');
  }
  const params = [...url.searchParams.keys()];
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname.endsWith('.neon.tech') ||
    !url.username ||
    !url.password ||
    decodeURIComponent(url.pathname.slice(1)) !== target.databaseName ||
    url.hash ||
    url.searchParams.get('sslmode') !== 'require' ||
    url.searchParams.get('sslaccept') !== 'strict' ||
    params.length !== 2 ||
    new Set(params).size !== 2 ||
    params.some((key) => !['sslmode', 'sslaccept'].includes(key)) ||
    decodeURIComponent(url.username) !== 'mentoralm_migrator'
  )
    throw Error('Rehearsal connection does not match a strict Neon target.');
  return url;
}

export function assertVerifiedNeonBranch(
  target: RehearsalTarget,
  branch: NeonBranchIdentity,
  endpoints: NeonEndpointIdentity[],
) {
  const branchName = typeof branch.name === 'string' ? branch.name : '';
  const connectionHost = new URL(target.connectionUrl).hostname;
  const endpointMatch = endpoints.some(
    (endpoint) =>
      endpoint.branch_id === target.branchId &&
      endpoint.host === connectionHost,
  );
  if (
    branch.id !== target.branchId ||
    branch.project_id !== target.projectId ||
    branch.primary !== false ||
    !branchName ||
    /(^|[-_])(prod(?:uction)?|main|primary)([-_]|$)/i.test(branchName) ||
    !endpointMatch
  )
    throw Error('Neon branch/endpoint identity could not be verified.');
}

export function assertExpectedMigrationPrefix(
  rows: Array<{
    migration_name?: string;
    checksum?: string;
    started_at?: unknown;
    finished_at?: unknown;
    rolled_back_at?: unknown;
    applied_steps_count?: number;
  }>,
) {
  const programsStart = migrationManifest.findIndex(
    (migration) => migration.name === programsRehearsalMigrations[0],
  );
  const expected = migrationManifest.slice(0, programsStart);
  const applied = rows.filter((row) => row.rolled_back_at == null);
  const rolledBack = rows.filter((row) => row.rolled_back_at != null);
  const historical = rolledBack[0];
  const retry = applied[0];
  const millis = (value: unknown) =>
    value instanceof Date ? value.getTime() : Date.parse(String(value));
  const start = millis(historical?.started_at);
  const rollback = millis(historical?.rolled_back_at);
  const retryStart = millis(retry?.started_at);
  if (
    programsStart !== expected.length ||
    !programsRehearsalMigrations.every(
      (name, index) => migrationManifest[programsStart + index]?.name === name,
    ) ||
    rows.length !== expected.length + 1 ||
    applied.length !== expected.length ||
    rolledBack.length !== 1 ||
    historical?.migration_name !== expected[0]?.name ||
    historical?.checksum !== expected[0]?.checksum ||
    historical?.finished_at != null ||
    historical?.applied_steps_count !== 0 ||
    !Number.isFinite(start) ||
    !Number.isFinite(rollback) ||
    !Number.isFinite(retryStart) ||
    !(start < rollback && rollback < retryStart) ||
    applied.some((row, index) => {
      const started = millis(row.started_at);
      const finished = millis(row.finished_at);
      return (
        row.migration_name !== expected[index]?.name ||
        row.checksum !== expected[index]?.checksum ||
        row.finished_at == null ||
        row.rolled_back_at != null ||
        row.applied_steps_count !== 1 ||
        !Number.isFinite(started) ||
        !Number.isFinite(finished) ||
        !(started < finished)
      );
    })
  )
    throw Error('Unexpected migration history for rehearsal target.');
  return programsRehearsalMigrations;
}
