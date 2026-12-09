import { loadEnvConfig } from '@next/env';
import { getDatabase } from '../../src/lib/db/client';
import { PrismaWelcomeEmailRepository } from '../../src/lib/welcome-email/repository';
import { runWelcomeEmailWorker } from '../../src/lib/welcome-email/service';
import { assertDevelopmentWelcomeWorkerReady } from './welcome-email-worker-guard';

async function main() {
  loadEnvConfig(process.cwd());
  assertDevelopmentWelcomeWorkerReady(process.env, process.argv.slice(2));
  const repository = new PrismaWelcomeEmailRepository(getDatabase());
  const result = await runWelcomeEmailWorker({ repository, limit: 10 });
  console.info(JSON.stringify(result));
  if (result.disabled) process.exitCode = 2;
}

main().catch(() => {
  console.error('Development welcome email worker refused or stopped.');
  process.exitCode = 1;
});
