import { withRequestContext } from '@/lib/production/request-context';
import { requireAdminActor } from '@/lib/admin/session';
import { AdminRepository } from '@/lib/admin/repository';
import { clerkDirectory } from '@/lib/admin/directory';
import { AdminRecordings } from '@/lib/admin/recordings';
import { adminHandle, adminId, type HandleKind } from '@/lib/admin/handles';
import { getDatabase } from '@/lib/db/client';
import { privateJson, requestBody } from '@/lib/student/http';
import { adminResponse } from '@/lib/admin/http';
import { StudentError } from '@/lib/student/errors';
import { mutationLimiter } from '@/lib/student/abuse';
import { multipartBody } from '@/lib/storage/submissions';
import { sameOrigin } from '@/lib/production/origin';
import { maxPrivateVideoBytes } from '@/lib/storage/object-storage';
import { Readable } from 'node:stream';
import { privateUploadsEnabled } from '@/lib/platform/private-uploads';
import { AdminBatchEnrollment } from '@/lib/admin/batch-enrollment';
import { AdminOperations } from '@/lib/admin/operations';
export const dynamic = 'force-dynamic';
async function handler(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return withRequestContext(request, () =>
    adminResponse(async () => {
      const actor = await requireAdminActor(),
        db = getDatabase(),
        repo = new AdminRepository(db, actor.id, clerkDirectory);
      const { path } = await params,
        [area, ref, action] = path;
      const q = Object.fromEntries(new URL(request.url).searchParams);
      if (
        request.method === 'PUT' &&
        area === 'sessions' &&
        path.length === 4 &&
        action === 'recording' &&
        path[3] === 'upload'
      ) {
        if (
          !sameOrigin(request) ||
          !request.body ||
          !['video/mp4', 'video/webm'].includes(
            request.headers.get('content-type') || '',
          )
        )
          throw new StudentError('FORBIDDEN');
        await mutationLimiter.check(actor.id, 'academic');
        await mutationLimiter.check(actor.id, 'upload');
        const sizeHeader = request.headers.get('x-recording-size') || '';
        if (!/^\d{1,10}$/.test(sizeHeader))
          throw new StudentError('INVALID_INPUT');
        const size = Number(sizeHeader);
        const contentLength = request.headers.get('content-length');
        if (
          !Number.isSafeInteger(size) ||
          size <= 0 ||
          size > maxPrivateVideoBytes ||
          (contentLength !== null && Number(contentLength) !== size)
        )
          throw new StudentError('INVALID_INPUT');
        function decodeHeader(name: string, max: number) {
          const value = request.headers.get(name) || '';
          if (value.length > max * 3) throw new StudentError('INVALID_INPUT');
          try {
            return decodeURIComponent(value);
          } catch {
            throw new StudentError('INVALID_INPUT');
          }
        }
        const fileName = decodeHeader('x-recording-name', 120);
        const title = decodeHeader('x-recording-title', 160),
          description = decodeHeader('x-recording-description', 2000);
        const body = Readable.fromWeb(
          request.body as import('node:stream/web').ReadableStream<Uint8Array>,
        );
        await new AdminRecordings(db, actor.id).change(
          adminId('session', ref),
          { action: 'UPLOAD', title, description },
          undefined,
          {
            body,
            size,
            fileName,
            mimeType: request.headers.get('content-type')!,
            signal: request.signal,
          },
        );
        return privateJson({ saved: true });
      }
      if (request.method === 'GET') {
        if (path.length === 1 && area === 'overview')
          return privateJson(await repo.overview());
        if (path.length === 1 && area === 'students')
          return privateJson(await repo.students(q));
        if (path.length === 2 && area === 'students')
          return privateJson(await repo.student(adminId('student', ref)));
        if (path.length === 1 && area === 'batches')
          return privateJson(await repo.batches(q));
        if (path.length === 2 && area === 'batches')
          return privateJson(await repo.batch(adminId('batch', ref), q));
        if (path.length === 2 && area === 'sessions')
          return privateJson(await repo.liveClass(adminId('session', ref)));
        if (
          area === 'choices' &&
          path.length === 2 &&
          ['courses', 'programs', 'instructors', 'items', 'batches'].includes(
            ref,
          )
        )
          return privateJson(
            await repo.choices(
              ref as 'courses',
              ref === 'items' ? adminId('course', q.course || '') : q.q,
            ),
          );
        throw new StudentError('NOT_FOUND');
      }
      if (request.method !== 'POST') throw new StudentError('NOT_FOUND');
      await mutationLimiter.check(actor.id, 'academic');
      if (
        area === 'sessions' &&
        path.length === 3 &&
        action === 'recording' &&
        request.headers.get('content-type')?.startsWith('multipart/form-data;')
      ) {
        // Recording upload stays fail-closed independently of this flag.
        if (!privateUploadsEnabled()) throw new StudentError('UNAVAILABLE');
        await mutationLimiter.check(actor.id, 'upload');
        const form = await multipartBody(request),
          entries = [...form.entries()],
          allowed = new Set(['action', 'title', 'description', 'file']);
        if (
          entries.some(([key]) => !allowed.has(key)) ||
          new Set(entries.map(([key]) => key)).size !== entries.length ||
          entries.length !== 4
        )
          throw new StudentError('INVALID_INPUT');
        const actionValue = form.get('action'),
          file = form.get('file');
        if (actionValue !== 'UPLOAD' || !(file instanceof File))
          throw new StudentError('INVALID_INPUT');
        await new AdminRecordings(db, actor.id).change(
          adminId('session', ref),
          {
            action: actionValue,
            title: form.get('title') || null,
            description: form.get('description') || null,
          },
          file,
        );
        return privateJson({ saved: true });
      }
      const body = await requestBody(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new StudentError('INVALID_INPUT');
      const draft = body as Record<string, unknown>;
      if (area === 'sessions' && path.length === 3 && action === 'cancel') {
        if (!sameOrigin(request)) throw new StudentError('FORBIDDEN');
        await new AdminOperations(db, actor.id).cancelSession(
          adminId('session', ref),
        );
        return privateJson({ cancelled: true });
      }
      function map(value: unknown, kind: HandleKind) {
        return value === null
          ? null
          : typeof value === 'string'
            ? adminId(kind, value)
            : value;
      }
      if (area === 'students' && path.length === 3) {
        const id = adminId('student', ref);
        if (action === 'access') await repo.override(id, draft);
        else if (action === 'enrollments')
          await repo.enrollment(id, {
            ...draft,
            courseId: map(draft.courseId, 'course'),
          });
        else throw new StudentError('NOT_FOUND');
        return privateJson({ saved: true });
      }
      if (area === 'batches') {
        if (path.length === 1 || path.length === 2) {
          const id = await repo.saveBatch(ref ? adminId('batch', ref) : null, {
            ...draft,
            courseId: map(draft.courseId, 'course'),
            programId: map(draft.programId, 'program'),
          });
          return privateJson({ ref: adminHandle('batch', id) });
        }
        const id = adminId('batch', ref);
        if (path.length === 3 && action === 'memberships') {
          const userId = map(draft.userId, 'student');
          if (draft.status === 'ACTIVE' && typeof userId === 'string')
            await new AdminBatchEnrollment(
              db,
              actor.id,
              clerkDirectory,
            ).addExisting(ref, [adminHandle('student', userId)]);
          else await repo.membership(id, { ...draft, userId });
        } else if (path.length === 3 && action === 'instructors')
          await repo.instructor(id, {
            ...draft,
            instructorId: map(draft.instructorId, 'instructor'),
          });
        else if (path.length === 3 && action === 'sessions') {
          const sessionId = await repo.session(id, null, {
            ...draft,
            courseId: map(draft.courseId, 'course'),
            itemId: map(draft.itemId, 'item'),
            instructorId: map(draft.instructorId, 'instructor'),
          });
          return privateJson({ ref: adminHandle('session', sessionId) });
        } else if (path.length === 4 && action === 'sessions') {
          await repo.session(id, adminId('session', path[3]), {
            ...draft,
            courseId: map(draft.courseId, 'course'),
            itemId: map(draft.itemId, 'item'),
            instructorId: map(draft.instructorId, 'instructor'),
          });
        } else if (path.length === 3 && action === 'access') {
          if (
            Object.keys(draft).length !== 1 ||
            typeof draft.value !== 'boolean'
          )
            throw new StudentError('INVALID_INPUT');
          await repo.batchAccess(id, draft.value);
        } else throw new StudentError('NOT_FOUND');
        return privateJson({ saved: true });
      }
      if (area === 'sessions' && path.length === 3 && action === 'recording') {
        await new AdminRecordings(db, actor.id).change(
          adminId('session', ref),
          draft,
        );
        return privateJson({ saved: true });
      }
      throw new StudentError('NOT_FOUND');
    }),
  );
}
export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as DELETE,
  handler as PATCH,
};
