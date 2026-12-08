import {
  neonDirectUrl,
  type Environment,
} from '../../src/lib/production/config';

const PG_OVERRIDE_KEYS = [
  'PGHOST',
  'PGPORT',
  'PGDATABASE',
  'PGUSER',
  'PGPASSWORD',
  'PGOPTIONS',
] as const;

export interface ReadOnlyRolePrivileges {
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolreplication: boolean;
  rolbypassrls: boolean;
  database_create: boolean;
  schema_create: boolean;
  any_table_write: boolean;
  any_sequence_write: boolean;
  has_role_membership: boolean;
}

export function readOnlyRoleHasExcessPrivileges(
  role: ReadOnlyRolePrivileges | undefined,
) {
  return (
    !role ||
    role.rolsuper ||
    role.rolcreatedb ||
    role.rolcreaterole ||
    role.rolreplication ||
    role.rolbypassrls ||
    role.database_create ||
    role.schema_create ||
    role.any_table_write ||
    role.any_sequence_write ||
    role.has_role_membership
  );
}

function databaseOperatorEnvironment(env: Environment, command: string) {
  if (
    env.MENTORALM_ENV !== 'production' ||
    env.NODE_ENV !== 'production' ||
    env.PRODUCTION_DATABASE_NAME !== 'mentoralm'
  ) {
    throw Error('Production database environment required.');
  }

  const raw = env as unknown as Record<string, string | undefined>;

  if (PG_OVERRIDE_KEYS.some((key) => raw[key])) {
    throw Error('PostgreSQL environment overrides are forbidden.');
  }

  const isDeploy = command === 'deploy';
  const target = neonDirectUrl(
    isDeploy
      ? env.MIGRATION_DATABASE_URL
      : env.PRODUCTION_READONLY_DATABASE_URL,
    env.PRODUCTION_DATABASE_NAME,
  );

  if (
    target.username !== (isDeploy ? 'mentoralm_migrator' : 'mentoralm_readonly')
  )
    throw Error('Production database role mismatch.');

  if (isDeploy) {
    const runtime = neonDirectUrl(
      env.DATABASE_URL,
      env.PRODUCTION_DATABASE_NAME,
    );
    if (
      runtime.username !== 'mentoralm_runtime' ||
      runtime.hostname !== target.hostname
    )
      throw Error('Production runtime/migrator branch mismatch.');
  }
  return target;
}

export function operatorIntent(
  env: Environment,
  command: string,
  args: string[],
) {
  if (!['preflight', 'deploy', 'status'].includes(command))
    throw Error('Production intent required.');

  const u = databaseOperatorEnvironment(env, command);

  const input = new Map<string, string>();

  for (const arg of args) {
    const m = /^--([a-z-]+)=(.+)$/.exec(arg);

    if (
      !m ||
      input.has(m[1]) ||
      ![
        'confirm-production',
        'expected-host',
        'change-ticket',
        'backup-reference',
        'backup-timestamp',
      ].includes(m[1])
    )
      throw Error('Invalid operator input.');

    input.set(m[1], m[2]);
  }

  if (
    input.get('confirm-production') !== env.PRODUCTION_DATABASE_NAME ||
    input.get('expected-host') !== u.hostname ||
    !/^[a-zA-Z0-9_.:-]{1,120}$/.test(input.get('change-ticket') || '')
  )
    throw Error('Target confirmation required.');

  if (command === 'deploy') {
    const timestamp = Date.parse(input.get('backup-timestamp') || '');
    const age = Date.now() - timestamp;

    if (
      !/^[a-zA-Z0-9_.:-]{1,120}$/.test(input.get('backup-reference') || '') ||
      !Number.isFinite(timestamp) ||
      age < 0 ||
      age > 86400000
    )
      throw Error('Recent verified backup evidence required.');
  }

  return {
    url: u,
    database: env.PRODUCTION_DATABASE_NAME!,
    schema: 'public',
    ticket: input.get('change-ticket')!,
  };
}
