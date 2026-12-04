import { auth, currentUser } from '@clerk/nextjs/server';
import { withRequestContext } from '@/lib/production/request-context';
import { getDatabase } from '@/lib/db/client';
import { requestBody, privateJson, studentResponse } from '@/lib/student/http';
import { StudentError } from '@/lib/student/errors';
import { isAuthConfigured } from '@/lib/auth/config';
import { mutationLimiter } from '@/lib/student/abuse';
import { InstructorLiveClasses } from '@/lib/lms/instructor-live-classes';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      if (!isAuthConfigured()) throw new StudentError('UNAUTHENTICATED');
      const clerkSession = await auth();
      if (!clerkSession.userId) throw new StudentError('UNAUTHENTICATED');
      const body = await requestBody(request);
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length ||
        new URL(request.url).search
      )
        throw new StudentError('INVALID_INPUT');

      const db = getDatabase();
      const actor = await db.user.findUnique({
        where: { clerkUserId: clerkSession.userId },
        select: { id: true, clerkUserId: true, role: true },
      });
      if (!actor || actor.role !== 'INSTRUCTOR')
        throw new StudentError('FORBIDDEN');
      await mutationLimiter.check(actor.id, 'learning');

      const clerkUser = await currentUser();
      if (!clerkUser || clerkUser.id !== actor.clerkUserId)
        throw new StudentError('UNAUTHENTICATED');
      const email = clerkUser.emailAddresses.find(
        (entry) => entry.id === clerkUser.primaryEmailAddressId,
      )?.emailAddress;
      if (!email) throw new StudentError('UNAVAILABLE');

      const sessionId = (await params).sessionId;
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(sessionId))
        throw new StudentError('NOT_FOUND');
      return privateJson(
        await new InstructorLiveClasses(db, actor.id).join(sessionId, {
          firstName: clerkUser.firstName || 'Instructor',
          lastName: clerkUser.lastName || 'MentoraLM',
          email,
        }),
      );
    }),
  );
}
