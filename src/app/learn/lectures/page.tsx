import { clerkDirectory } from '@/lib/admin/directory';
import { LiveClasses } from '@/lib/lms/live-classes';
import { getDatabase } from '@/lib/db/client';
import { getCurrentStudent } from '@/lib/student/session';
import { LiveClassList } from '@/components/lms/LiveClassList';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { getLearningRepository } from '@/lib/lms/services';
import { LectureList } from '@/components/lms/LectureList';
import { LmsPageHeader } from '@/components/lms/LmsPrimitives';
import { RecordingLibrary } from '@/components/lms/RecordingLibrary';
export const dynamic = 'force-dynamic';
export default function Lectures() {
  return (
    <LmsBoundary
      load={async () => (
        <>
          <LmsPageHeader
            title="Lectures"
            description="Lessons and learning activities in your enrolled courses."
          />
          <LiveClassList
            classes={await new LiveClasses(
              getDatabase(),
              (await getCurrentStudent()).id,
              undefined,
              clerkDirectory,
            ).list()}
          />
          <RecordingLibrary />
          <LectureList
            courses={await (await getLearningRepository()).courses()}
          />
        </>
      )}
    />
  );
}
