import { withRequestContext } from '@/lib/production/request-context';
import { getDatabase } from '@/lib/db/client';
import { AdminBatchEnrollment } from '@/lib/admin/batch-enrollment';
import { clerkDirectory } from '@/lib/admin/directory';
import { privateJson, studentResponse } from '@/lib/student/http';
import { batchRegistrationEnabled } from '@/lib/platform/batch-registration';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return withRequestContext(request, () =>
    studentResponse(async () => {
      const { token } = await params;
      const preview = await new AdminBatchEnrollment(
        getDatabase(),
        'public-registration-preview',
        clerkDirectory,
      ).registrationPreview(token);
      return privateJson({
        ...preview,
        registrationOpen: batchRegistrationEnabled(),
      });
    }),
  );
}
