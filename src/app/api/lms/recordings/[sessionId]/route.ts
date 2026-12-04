import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import {
  authorizedRecording,
  configuredRecordingStore,
} from '@/lib/admin/recordings';
import { createRecordingPlaybackHandler } from '@/lib/admin/recording-playback-route';
export const dynamic = 'force-dynamic';
export const GET = createRecordingPlaybackHandler({
  getCurrentStudent,
  getDatabase,
  configuredRecordingStore,
  authorizedRecording,
});
