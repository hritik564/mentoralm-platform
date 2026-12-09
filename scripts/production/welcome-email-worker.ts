import { getDatabase } from '../../src/lib/db/client';
import { PrismaWelcomeEmailRepository } from '../../src/lib/welcome-email/repository';
import { runWelcomeEmailWorker } from '../../src/lib/welcome-email/service';

async function main() {
  if (
    process.env.MENTORALM_ENV !== 'production' ||
    process.env.NODE_ENV !== 'production'
  )
    throw new Error('Production worker environment required.');

  const repository = new PrismaWelcomeEmailRepository(getDatabase());
  const result = await runWelcomeEmailWorker({ repository, limit: 10 });
  console.info(JSON.stringify(result));
  if (result.disabled) process.exitCode = 2;
}

main().catch(() => {
  console.error('Welcome email worker stopped; details withheld.');
  process.exitCode = 1;
});
