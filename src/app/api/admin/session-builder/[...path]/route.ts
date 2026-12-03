import { withRequestContext } from '@/lib/production/request-context';
import { adminResponse } from '@/lib/admin/http';
import { requireAdminActor } from '@/lib/admin/session';
import { getDatabase } from '@/lib/db/client';
import { clerkDirectory } from '@/lib/admin/directory';
import { GuidedSessions } from '@/lib/admin/guided-sessions';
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
      const url = new URL(request.url);
      if (
        path.length < 2 ||
        (url.search &&
          (request.method !== 'GET' ||
            [...url.searchParams.keys()].some(
              (k) => !['batch', 'occurrence'].includes(k),
            ) ||
            [...url.searchParams.keys()].some(
              (k) => url.searchParams.getAll(k).length !== 1,
            )))
      )
        throw new StudentError('INVALID_INPUT');
      const course = adminId('course', path[0]),
        section = adminId('section', path[1]),
        repo = new GuidedSessions(
          getDatabase(),
          actor.id,
          undefined,
          clerkDirectory,
        );
      if (request.method === 'GET' && path.length === 2)
        return privateJson(
          await repo.view(
            course,
            section,
            url.searchParams.has('batch')
              ? adminId('batch', url.searchParams.get('batch')!)
              : undefined,
            url.searchParams.has('occurrence')
              ? adminId('session', url.searchParams.get('occurrence')!)
              : undefined,
          ),
        );
      await mutationLimiter.check(actor.id, 'academic');
      const body = await requestBody(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new StudentError('INVALID_INPUT');
      const b = body as Record<string, unknown>;
      if (
        request.method === 'POST' &&
        path[2] === 'schedule' &&
        (path.length === 3 || path.length === 4)
      ) {
        const { batchRef, instructorRef, itemRef, ...rest } = b;
        const id = await repo.schedule(
          course,
          section,
          path[3] ? adminId('session', path[3]) : null,
          {
            ...rest,
            batchId: adminId('batch', String(batchRef)),
            instructorId: instructorRef
              ? adminId('instructor', String(instructorRef))
              : null,
            itemId: itemRef ? adminId('item', String(itemRef)) : null,
          },
        );
        return privateJson({ ref: adminHandle('session', id) });
      }
      if (
        request.method === 'POST' &&
        path.length === 4 &&
        path[3] === 'access'
      )
        return privateJson({
          ref: adminHandle(
            'session',
            await repo.access(
              course,
              section,
              adminId('session', path[2]),
              body,
            ),
          ),
        });
      throw new StudentError('NOT_FOUND');
    }),
  );
}
export { handler as GET, handler as POST };
