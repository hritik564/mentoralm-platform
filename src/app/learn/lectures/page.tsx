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
import { MobileLearnSessions } from '@/components/lms/MobileLearnSessions';
import { configuredRecordingStore } from '@/lib/admin/recordings';
export const dynamic = 'force-dynamic';
export default function Lectures() {
  return (
    <LmsBoundary
      load={async () => (
        <>
          {await (async () => {
            const courses = await (await getLearningRepository()).courses();
            const classes = await new LiveClasses(
              getDatabase(),
              (await getCurrentStudent()).id,
              undefined,
              clerkDirectory,
            ).list();
            return (
              <>
                <div className="lms-b-desktop-tablet">
                  <LmsPageHeader
                    title="Learn"
                    description="Lessons and learning activities in your enrolled courses."
                  />
                  <LiveClassList classes={classes} />
                  <RecordingLibrary />
                  <LectureList courses={courses} />
                </div>
                <div className="lms-mobile-learn">
                  <LmsPageHeader title="My Sessions" />
                  <MobileLearnSessions
                    courses={courses}
                    recordingPlaybackAvailable={
                      configuredRecordingStore() !== null
                    }
                  />
                </div>
              </>
            );
          })()}
        </>
      )}
    />
  );
}
