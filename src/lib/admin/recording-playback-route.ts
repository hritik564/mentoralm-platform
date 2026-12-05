import 'server-only';
import { withRequestContext } from '../production/request-context';
import { StudentError } from '../student/errors';
import { studentResponse } from '../student/http';
import type { PrismaClient } from '../../generated/prisma/client';
import type { RecordingStore } from './recordings';
import { authorizedRecording } from './recordings';

type PlaybackDependencies = {
  getCurrentStudent: () => Promise<{ id: string }>;
  getDatabase: () => PrismaClient;
  configuredRecordingStore: () => RecordingStore | null;
  authorizedRecording: typeof authorizedRecording;
};

/** Shared route contract; the application adapter supplies canonical Clerk identity resolution. */
export function createRecordingPlaybackHandler(
  dependencies: PlaybackDependencies,
) {
  return async function GET(
    request: Request,
    { params }: { params: Promise<{ sessionId: string }> },
  ) {
    return withRequestContext(request, () =>
      studentResponse(async () => {
        const actor = await dependencies.getCurrentStudent();
        const { sessionId } = await params,
          url = new URL(request.url),
          course = url.searchParams.get('course') || '',
          item = url.searchParams.get('item') || '';
        if (
          ![sessionId, course, item].every((id) =>
            /^[a-zA-Z0-9_-]{1,100}$/.test(id),
          )
        )
          throw new StudentError('NOT_FOUND');
        const recording = await dependencies.authorizedRecording(
            dependencies.getDatabase(),
            actor.id,
            course,
            item,
            sessionId,
          ),
          store = dependencies.configuredRecordingStore();
        if (!store || store.name !== recording.storageProvider)
          throw new StudentError('UNAVAILABLE');
        const delivered = await store.deliver(recording.assetRef!, request);
        const headers = new Headers(delivered.headers);
        headers.set('Cache-Control', 'private, no-store');
        headers.set('Vary', 'Cookie, Authorization');
        return new Response(delivered.body, {
          status: delivered.status,
          headers,
        });
      }),
    );
  };
}
