import { withRequestContext } from '@/lib/production/request-context';
import { adminResponse } from '@/lib/admin/http';
import { requireAdminActor } from '@/lib/admin/session';
import { getDatabase } from '@/lib/db/client';
import { QuizBuilder } from '@/lib/admin/quiz-builder';
import { adminId, adminHandle } from '@/lib/admin/handles';
import { privateJson, requestBody } from '@/lib/student/http';
import { mutationLimiter } from '@/lib/student/abuse';
import { sameOrigin } from '@/lib/production/origin';
import { StudentError } from '@/lib/student/errors';

export const dynamic = 'force-dynamic';

async function handler(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return withRequestContext(request, () =>
    adminResponse(async () => {
      const actor = await requireAdminActor();
      const { path } = await params;
      if (path.length < 2 || path.length > 3)
        throw new StudentError('NOT_FOUND');
      const courseId = adminId('course', path[0]);
      const sectionId = adminId('section', path[1]);
      const itemId = path[2] ? adminId('item', path[2]) : null;
      const service = new QuizBuilder(getDatabase(), actor.id);
      if (request.method === 'GET')
        return privateJson(
          await service.view(courseId, sectionId, itemId || undefined),
        );
      if (request.method !== 'POST') throw new StudentError('NOT_FOUND');
      if (!sameOrigin(request)) throw new StudentError('FORBIDDEN');
      await mutationLimiter.check(actor.id, 'academic');
      const body = await requestBody(request, 65_536);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new StudentError('INVALID_INPUT');
      const draft = body as Record<string, unknown>;
      if (draft.action === 'UNPUBLISH') {
        if (!itemId) throw new StudentError('INVALID_INPUT');
        await service.unpublish(courseId, sectionId, itemId);
        return privateJson({ saved: true });
      }
      const questions = Array.isArray(draft.questions)
        ? draft.questions.map((question) => {
            if (!question || typeof question !== 'object')
              throw new StudentError('INVALID_INPUT');
            const value = question as Record<string, unknown>;
            return {
              ...value,
              ref: value.ref ? adminId('question', String(value.ref)) : null,
            };
          })
        : draft.questions;
      const savedId = await service.save(courseId, sectionId, itemId, {
        ...draft,
        questions,
      });
      return privateJson({ ref: adminHandle('item', savedId) });
    }),
  );
}

export { handler as GET, handler as POST };
