import { loadEnvConfig } from '@next/env';
import { localSeedUrl, verifyDatabase } from '../../scripts/lms-owner/safety';
import {
  assertMobileAcceptanceEnvironment,
  assertMobileCluster,
  validateMobileAcceptanceUrl,
  verifyMobileAcceptanceDatabase,
} from '../../scripts/local-database/mobile-acceptance-guard';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';

loadEnvConfig(process.cwd(), true);

export async function verifiedLmsTestDatabase() {
  if (process.env.MOBILE_ACCEPTANCE_MODE !== '1') {
    const url = localSeedUrl(process.env);
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }, { schema: 'public' }),
    });
    await verifyDatabase(db);
    return { url, db };
  }
  assertMobileAcceptanceEnvironment(process.env);
  assertMobileCluster(process.env);
  const url = validateMobileAcceptanceUrl(
    process.env.MOBILE_ACCEPTANCE_DATABASE_URL,
    'app',
  ).toString();
  await verifyMobileAcceptanceDatabase('app', new URL(url), {
    requireCurrent: true,
  });
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }, { schema: 'public' }),
  });
  return { url, db };
}
