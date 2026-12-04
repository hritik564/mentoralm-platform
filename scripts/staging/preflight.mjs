import { validateEnvironment } from '../../src/lib/production/config-runtime.mjs';

try {
  const configuration = validateEnvironment();
  if (configuration.mode !== 'staging') throw Error();
  console.log(
    JSON.stringify({
      result: 'STAGING_CONFIGURATION_VALID',
      database: 'isolated non-production target',
      clerk: 'Development instance',
      rateLimit: 'isolated Upstash target',
      payments: 'disabled',
      media:
        'private object storage configured; availability is checked by readiness',
    }),
  );
} catch {
  console.error(JSON.stringify({ result: 'STAGING_CONFIGURATION_REJECTED' }));
  process.exitCode = 1;
}
