import { withRequestContext } from '@/lib/production/request-context';
import { studentResponse, privateJson, requestBody } from '@/lib/student/http';
import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import { LiveClasses } from '@/lib/lms/live-classes';
import { StudentError } from '@/lib/student/errors';
import { mutationLimiter } from '@/lib/student/abuse';
export const dynamic = 'force-dynamic';
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      const actor = await getCurrentStudent();
      await mutationLimiter.check(actor.id, 'learning');
      const body = await requestBody(request);
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length ||
        new URL(request.url).search
      )
        throw new StudentError('INVALID_INPUT');
      return privateJson(
        await new LiveClasses(getDatabase(), actor.id).join(
          (await params).sessionId,
        ),
      );
    }),
  );
}
