import { auth, currentUser } from '@clerk/nextjs/server';
import { withRequestContext } from '@/lib/production/request-context';
import { sameOrigin } from '@/lib/production/origin';
import { getDatabase } from '@/lib/db/client';
import { AdminBatchEnrollment } from '@/lib/admin/batch-enrollment';
import { privateJson, requestBody, studentResponse } from '@/lib/student/http';
import { StudentError } from '@/lib/student/errors';
import { mutationLimiter } from '@/lib/student/abuse';
import { clerkDirectory } from '@/lib/admin/directory';
import { batchRegistrationEnabled } from '@/lib/platform/batch-registration';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
      if (!sameOrigin(request)) throw new StudentError('FORBIDDEN');
      const { userId } = await auth();
      if (!userId) throw new StudentError('UNAUTHENTICATED');
      await mutationLimiter.check(userId, 'batch-registration');
      const identity = await currentUser();
      if (!identity || identity.id !== userId)
        throw new StudentError('UNAUTHENTICATED');
      const primary = identity.emailAddresses.find(
        (entry) => entry.id === identity.primaryEmailAddressId,
      );
      if (!primary?.emailAddress) throw new StudentError('FORBIDDEN');
      const raw = await requestBody(request, 16384);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new StudentError('INVALID_INPUT');
      const body = raw as Record<string, unknown>;
      if (Object.keys(body).some((key) => key !== 'code'))
        throw new StudentError('INVALID_INPUT');
      if (body.code !== undefined && typeof body.code !== 'string')
        throw new StudentError('INVALID_INPUT');
      const { token } = await params;
      const result = await new AdminBatchEnrollment(
        getDatabase(),
        userId,
        clerkDirectory,
      ).claim(token, {
        clerkUserId: userId,
        email: primary.emailAddress,
        emailVerified: primary.verification?.status === 'verified',
        code: body.code as string | undefined,
      });
      return privateJson(result);
    }),
  );
}
