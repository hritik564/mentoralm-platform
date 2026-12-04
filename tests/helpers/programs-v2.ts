import { isolatedDatabase } from './d4-database';
import { AcademicAuthoring } from '../../src/lib/admin/academic/authoring';
export const courseData = {
  title: 'AI Basic',
  description: 'Foundations of AI',
  programId: null as string | null,
  thumbnailPath: '/images/campus.webp',
  thumbnailAlt: 'Campus',
  publicPath: '/#programs',
  published: false,
  academicCompletionEnabled: false,
  certificateEnabled: false,
  requiredAttendancePercent: null,
};
export async function programsFixture() {
  const fixture = await isolatedDatabase();
  const { db } = fixture;
  const admin = await db.user.create({
    data: { clerkUserId: 'programs_sprint_admin', role: 'ADMIN' },
  });
  await db.adminAuthorization.create({
    data: { userId: admin.id, permissions: ['ACADEMICS_MANAGE'] },
  });
  const staff = await db.user.create({
    data: { clerkUserId: 'programs_sprint_staff', role: 'ADMIN' },
  });
  await db.adminAuthorization.create({
    data: { userId: staff.id, permissions: ['MARKETPLACE_MANAGE'] },
  });
  return {
    ...fixture,
    admin,
    staff,
    authoring: new AcademicAuthoring(db, admin.id),
  };
}
