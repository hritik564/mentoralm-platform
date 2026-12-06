import { withRequestContext } from '@/lib/production/request-context';
import { adminResponse } from '@/lib/admin/http';
import { requireAdminActor } from '@/lib/admin/session';
import { getDatabase } from '@/lib/db/client';
import { RegistrationAdmin } from '@/lib/school-registration/admin';
import { schoolWebsiteOrigin } from '@/lib/school-registration/server';
import { adminId } from '@/lib/admin/handles';
import { privateJson, requestBody } from '@/lib/student/http';
import { mutationLimiter } from '@/lib/student/abuse';
import { StudentError } from '@/lib/student/errors';
import {
  schoolRegistrationAdminMutationAllowed,
  schoolRegistrationEnabled,
} from '@/lib/platform/school-registration';
export const dynamic = 'force-dynamic';
async function handler(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return withRequestContext(request, () =>
    adminResponse(async () => {
      const actor = await requireAdminActor(),
        { path } = await params,
        url = new URL(request.url);
      if (
        path.length < 2 ||
        path.length > 5 ||
        [...url.searchParams.keys()].some(
          (k) => url.searchParams.getAll(k).length !== 1,
        )
      )
        throw new StudentError('INVALID_INPUT');
      const course = adminId('course', path[0]),
        batch = adminId('batch', path[1]),
        r = new RegistrationAdmin(getDatabase(), actor.id),
        q = Object.fromEntries(url.searchParams);
      const registrationEnabled = schoolRegistrationEnabled();
      if (request.method === 'GET') {
        if (path.length === 2)
          return privateJson({
            ...(await r.view(course, batch, q)),
            registrationEnabled,
          });
        if (path.length === 3 && path[2] === 'applications')
          return privateJson(await r.applications(course, batch, q));
        throw new StudentError('NOT_FOUND');
      }
      if (url.search) throw new StudentError('INVALID_INPUT');
      await mutationLimiter.check(actor.id, 'academic');
      const body = await requestBody(request);
      if (
        !schoolRegistrationAdminMutationAllowed(path, body, registrationEnabled)
      )
        throw new StudentError('UNAVAILABLE');
      if (path.length === 3 && path[2] === 'invitations') {
        if (!body || typeof body !== 'object' || Array.isArray(body))
          throw new StudentError('INVALID_INPUT');
        const { sponsorshipRef, ...rest } = body as Record<string, unknown>;
        const origin = schoolWebsiteOrigin();
        const issued = await r.issue(course, batch, {
          ...rest,
          sponsorshipId: sponsorshipRef
            ? adminId('school-sponsor', String(sponsorshipRef))
            : null,
        });
        return privateJson({
          ref: issued.ref,
          url: `${origin}/school-invite#invite=${issued.token}`,
        });
      }
      if (path.length === 3 && path[2] === 'close') {
        if (JSON.stringify(body) !== '{}')
          throw new StudentError('INVALID_INPUT');
        await r.revoke(course, batch, null);
        return privateJson({ saved: true });
      }
      if (path.length === 4 && path[2] === 'invitations') {
        if (JSON.stringify(body) !== '{}')
          throw new StudentError('INVALID_INPUT');
        await r.revoke(course, batch, adminId('school-invitation', path[3]));
        return privateJson({ saved: true });
      }
      if (path.length === 3 && path[2] === 'sponsors') {
        return privateJson({ ref: await r.sponsor(course, batch, body) });
      }
      if (path.length === 4 && path[2] === 'sponsors') {
        await r.revokeSponsor(
          course,
          batch,
          adminId('school-sponsor', path[3]),
          body,
        );
        return privateJson({ saved: true });
      }
      if (path.length === 4 && path[2] === 'applications') {
        if (!body || typeof body !== 'object' || Array.isArray(body))
          throw new StudentError('INVALID_INPUT');
        let input = body as Record<string, unknown>;
        if (input.action === 'APPROVE') {
          const { sponsorshipRef, ...rest } = input;
          input = {
            ...rest,
            sponsorshipId: adminId('school-sponsor', String(sponsorshipRef)),
          };
        }
        await r.review(
          course,
          batch,
          adminId('school-application', path[3]),
          input,
        );
        return privateJson({ saved: true });
      }
      throw new StudentError('NOT_FOUND');
    }),
  );
}
export { handler as GET, handler as POST };
