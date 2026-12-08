import { withRequestContext } from '@/lib/production/request-context';
import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import { studentResponse, privateJson } from '@/lib/student/http';
import { StudentError } from '@/lib/student/errors';
import { accessiblePublishedRecordings } from '@/lib/admin/recordings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      const url = new URL(request.url),
        raw = url.searchParams.get('offset') || '0';
      if (!/^(0|[1-9][0-9]{0,4})$/.test(raw))
        throw new StudentError('INVALID_INPUT');
      const actor = await getCurrentStudent(),
        result = await accessiblePublishedRecordings(
          getDatabase(),
          actor.id,
          Number(raw),
        );
      return privateJson(result);
    }),
  );
}
