import {
  validateEnvironment,
  upstashConfiguration,
  type Environment,
} from './config';
import { migrationManifest } from './migrations';
export interface MigrationRow {
  migration_name: string;
  checksum: string;
  started_at?: unknown;
  finished_at: unknown;
  rolled_back_at: unknown;
  applied_steps_count?: number;
}
export function migrationsReady(rows: MigrationRow[], complete = true) {
  const applied = rows.filter((r) => !r.rolled_back_at);
  if (
    applied.some((r) => !r.finished_at) ||
    new Set(applied.map((r) => r.migration_name)).size !== applied.length
  )
    return false;
  if (
    applied.some(
      (r) =>
        !migrationManifest.some(
          (m) => m.name === r.migration_name && m.checksum === r.checksum,
        ),
    )
  )
    return false;
  const expected = complete
    ? migrationManifest
    : migrationManifest.slice(0, applied.length);
  return (
    expected.length === applied.length &&
    expected.every((m) => applied.some((r) => r.migration_name === m.name))
  );
}

/** Sanitized operator view of the verified committed migration prefix. */
export function migrationStatus(rows: MigrationRow[]) {
  const applied = rows
    .filter((row) => !row.rolled_back_at)
    .map(({ migration_name, checksum }) => ({
      name: migration_name,
      checksum,
    }));
  const appliedNames = new Set(applied.map((row) => row.name));
  return {
    applied,
    pending: migrationManifest
      .filter((migration) => !appliedNames.has(migration.name))
      .map(({ name, checksum }) => ({ name, checksum })),
    checksumConsistency: migrationsReady(rows, false),
  };
}
export async function readiness(
  env: Environment,
  probe: () => Promise<boolean>,
  limiterProbe: () => Promise<boolean> = async () => false,
  storageProbe: () => Promise<boolean> = async () => false,
) {
  try {
    const config = validateEnvironment(env);
    if (
      !env.DATABASE_URL ||
      !env.CLERK_SECRET_KEY ||
      !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
    )
      return false;
    if (!(await probe())) return false;
    if (config.mode !== 'production' && config.mode !== 'staging') return true;
    upstashConfiguration(env);
    if (!(await limiterProbe())) return false;
    return config.mode === 'staging' ? await storageProbe() : true;
  } catch {
    return false;
  }
}
export function providerReadiness(env: Environment = process.env) {
  let distributed = false;
  const objectStorageConfigured =
    env.PRIVATE_STORAGE_PROVIDER === 's3-compatible' &&
    !!env.PRIVATE_STORAGE_ENDPOINT &&
    !!env.PRIVATE_STORAGE_REGION &&
    !!env.PRIVATE_STORAGE_BUCKET &&
    !!env.PRIVATE_STORAGE_ACCESS_KEY_ID &&
    !!env.PRIVATE_STORAGE_SECRET_ACCESS_KEY;
  try {
    upstashConfiguration(env);
    distributed = true;
  } catch {
    /* Missing/invalid configuration. */
  }
  return {
    objectStorage: objectStorageConfigured
      ? 'CONFIGURED — AVAILABILITY NOT PROBED'
      : 'NOT CONFIGURED',
    localFilesystem: 'NOT PRODUCTION READY',
    video: 'NOT CONFIGURED',
    certificateRendering: 'NOT CONFIGURED',
    email: 'NOT CONFIGURED',
    whatsApp: 'NOT CONFIGURED',
    inAppDelivery: 'NOT CONFIGURED',
    distributedRateLimiting: distributed
      ? 'CONFIGURED — AVAILABILITY NOT PROBED'
      : 'NOT CONFIGURED',
  } as const;
}
