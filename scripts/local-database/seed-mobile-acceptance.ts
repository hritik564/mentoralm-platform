import { loadEnvConfig } from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import {
  assertMobileAcceptanceEnvironment,
  assertMobileCluster,
  validateMobileAcceptanceUrl,
  verifyMobileAcceptanceDatabase,
} from './mobile-acceptance-guard';

async function main() {
  loadEnvConfig(process.cwd());
  assertMobileAcceptanceEnvironment(process.env);
  assertMobileCluster(process.env);
  const migrationUrl = validateMobileAcceptanceUrl(
    process.env.MOBILE_ACCEPTANCE_MIGRATION_DATABASE_URL,
    'migrator',
  );
  await verifyMobileAcceptanceDatabase('migrator', migrationUrl, {
    requireCurrent: true,
  });
  const clerkId = process.env.LMS_UI_OWNER;
  if (!clerkId?.startsWith('user_'))
    throw Error('An existing synthetic Development Clerk student is required.');
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const user = await clerk.users.getUser(clerkId);
  if (user.id !== clerkId) throw Error('Clerk Development identity mismatch.');

  const database = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: migrationUrl.toString() },
      { schema: 'public' },
    ),
  });
  try {
    const [users, programs, courses, sections, enrollments] = await Promise.all(
      [
        database.user.count(),
        database.program.count(),
        database.course.count(),
        database.section.count(),
        database.enrollment.count(),
      ],
    );
    if (users || programs || courses || sections || enrollments)
      throw Error('Refusing to seed a non-empty mobile acceptance database.');

    await database.$transaction(async (tx) => {
      const student = await tx.user.create({
        data: { clerkUserId: clerkId, lmsAccessOverride: 'ENABLED' },
        select: { id: true },
      });
      const program = await tx.program.create({
        data: {
          title: 'Synthetic Mobile Acceptance Program',
          description: 'Disposable local visual-review fixture.',
        },
        select: { id: true },
      });
      const course = await tx.course.create({
        data: {
          title: 'Synthetic Mobile Acceptance Course',
          description: 'Disposable local visual-review fixture.',
          programId: program.id,
          thumbnailPath: '/images/default-course.png',
          thumbnailAlt: 'Synthetic course artwork',
          publicPath: '/courses/synthetic-mobile-acceptance',
          published: true,
        },
        select: { id: true },
      });
      await tx.section.create({
        data: {
          courseId: course.id,
          title: 'Synthetic Session One',
          description: 'A published session fixture with no media.',
          position: 1,
          published: true,
        },
      });
      await tx.enrollment.create({
        data: { userId: student.id, courseId: course.id },
      });
    });
    console.info(
      'Created one synthetic authorized Student, published Course and Session in the isolated mobile acceptance database. No media or Batch was fabricated.',
    );
  } finally {
    await database.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    `Mobile acceptance fixture setup stopped: ${error instanceof Error ? error.message : 'unknown failure'}`,
  );
  process.exitCode = 1;
});
