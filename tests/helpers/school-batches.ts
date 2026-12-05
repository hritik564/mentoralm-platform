import { programsFixture, courseData } from './programs-v2';
import { GuidedBatches } from '../../src/lib/admin/guided-batches';
export async function schoolFixture() {
  const f = await programsFixture();
  await f.db.adminAuthorization.update({
    where: { userId: f.admin.id },
    data: {
      permissions: ['ACADEMICS_MANAGE', 'BATCHES_MANAGE', 'STUDENTS_MANAGE'],
    },
  });
  const program = await f.authoring.saveProgram(null, { title: 'YoungMinds' }),
    course = await f.authoring.saveCourse(null, {
      ...courseData,
      programId: program,
    }),
    other = await f.authoring.saveCourse(null, {
      ...courseData,
      title: 'Advanced',
      programId: program,
    });
  const instructor = await f.db.user.create({
    data: { clerkUserId: 'school_test_teacher', role: 'INSTRUCTOR' },
  });
  const directory = {
    search: async (q: string) =>
      q.includes('Teacher') ? [instructor.clerkUserId] : [],
    lookup: async (ids: string[]) =>
      new Map(
        ids.map((id) => [
          id,
          {
            name:
              id === instructor.clerkUserId
                ? 'School Teacher'
                : 'Student Example',
            email: 'fixture@example.test',
            phone: null,
            status: 'Active' as const,
          },
        ]),
      ),
  };
  return {
    ...f,
    program,
    course,
    other,
    instructor,
    directory,
    repo: new GuidedBatches(f.db, f.admin.id, directory),
  };
}
