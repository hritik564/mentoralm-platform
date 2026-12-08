import { withRequestContext } from '@/lib/production/request-context';
import { adminResponse } from '@/lib/admin/http';
import { requireAdminActor } from '@/lib/admin/session';
import { getDatabase } from '@/lib/db/client';
import { clerkDirectory } from '@/lib/admin/directory';
import { GuidedBatches } from '@/lib/admin/guided-batches';
import { adminId, adminHandle } from '@/lib/admin/handles';
import { privateJson, requestBody } from '@/lib/student/http';
import { mutationLimiter } from '@/lib/student/abuse';
import { StudentError } from '@/lib/student/errors';
export const dynamic = 'force-dynamic';
async function handler(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return withRequestContext(request, () =>
    adminResponse(async () => {
      const actor = await requireAdminActor(),
        { path } = await params;
      const url = new URL(request.url),
        q = Object.fromEntries(url.searchParams);
      if (
        !path.length ||
        path.length > 3 ||
        [...url.searchParams.keys()].some(
          (k) => url.searchParams.getAll(k).length > 1,
        )
      )
        throw new StudentError('INVALID_INPUT');
      const course = adminId('course', path[0]),
        repo = new GuidedBatches(getDatabase(), actor.id, clerkDirectory);
      if (request.method === 'GET') {
        if (path.length === 1) return privateJson(await repo.list(course, q));
        if (path.length === 2 && path[1] === 'instructors')
          return privateJson(await repo.instructors(course, q));
        const batch = adminId('batch', path[1]);
        if (path.length === 2)
          return privateJson(await repo.view(course, batch, q));
        if (path[2] === 'students')
          return privateJson(await repo.students(course, batch, q));
        throw new StudentError('NOT_FOUND');
      }
      if (url.search) throw new StudentError('INVALID_INPUT');
      await mutationLimiter.check(actor.id, 'academic');
      const body = await requestBody(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new StudentError('INVALID_INPUT');
      const b = body as Record<string, unknown>;
      let id: string;
      if (path.length <= 2) {
        const { instructorRefs, ...rest } = b;
        if (
          !Array.isArray(instructorRefs) ||
          instructorRefs.some((i) => typeof i !== 'string')
        )
          throw new StudentError('INVALID_INPUT');
        id = await repo.save(
          course,
          path[1] ? adminId('batch', path[1]) : null,
          {
            ...rest,
            instructorIds: instructorRefs.map((i) => adminId('instructor', i)),
          },
        );
      } else if (path[2] === 'instructors') {
        const { instructorRef, ...rest } = b;
        id = await repo.assign(course, adminId('batch', path[1]), {
          ...rest,
          instructorId: adminId('instructor', String(instructorRef)),
        });
      } else throw new StudentError('NOT_FOUND');
      return privateJson({ ref: adminHandle('batch', id) });
    }),
  );
}
export { handler as GET, handler as POST };
