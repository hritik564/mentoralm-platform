import { withRequestContext } from '@/lib/production/request-context';
import { studentResponse, requestBody, privateJson } from '@/lib/student/http';
import { getDatabase } from '@/lib/db/client';
import { SchoolRegistration } from '@/lib/school-registration/student';
import {
  schoolActor,
  schoolBrowser,
  setSchoolBrowser,
  requireSchoolWebsite,
  schoolHeaders,
} from '@/lib/school-registration/server';
import { mutationLimiter } from '@/lib/student/abuse';
import { StudentError } from '@/lib/student/errors';
export const dynamic = 'force-dynamic';
async function handler(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      requireSchoolWebsite(request);
      if (new URL(request.url).search) throw new StudentError('INVALID_INPUT');
      const { action } = await params,
        r = new SchoolRegistration(getDatabase());
      if (action === 'exchange' && request.method === 'POST') {
        await mutationLimiter.check(
          'school-public',
          'school-registration-anonymous',
        );
        const body = await requestBody(request);
        if (
          !body ||
          typeof body !== 'object' ||
          Array.isArray(body) ||
          Object.keys(body).length !== 1 ||
          typeof (body as { token?: unknown }).token !== 'string'
        )
          throw new StudentError('NOT_FOUND');
        const owner = await r.exchange(
          (body as { token: string }).token,
          (await schoolBrowser()) || undefined,
          (await schoolActor())?.id,
        );
        await setSchoolBrowser(owner);
        return privateJson({ ready: true });
      }
      const browser = await schoolBrowser();
      if (!browser) throw new StudentError('NOT_FOUND');
      const actor = await schoolActor();
      if (action === 'status' && request.method === 'GET') {
        if (actor) await r.claim(browser, actor.id);
        return Response.json(await r.read(browser, actor?.id), {
          headers: schoolHeaders,
        });
      }
      if (action === 'submit' && request.method === 'POST') {
        if (!actor) throw new StudentError('UNAUTHENTICATED');
        await mutationLimiter.check(actor.id, 'school-registration');
        return Response.json(
          await r.submit(browser, actor.id, await requestBody(request)),
          { headers: schoolHeaders },
        );
      }
      throw new StudentError('NOT_FOUND');
    }),
  );
}
export { handler as GET, handler as POST };
