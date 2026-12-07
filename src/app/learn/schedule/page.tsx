import { clerkDirectory } from '@/lib/admin/directory';
import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import { LiveClasses } from '@/lib/lms/live-classes';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LiveClassList } from '@/components/lms/LiveClassList';
import { RecordingLibrary } from '@/components/lms/RecordingLibrary';
import { LmsPageHeader } from '@/components/lms/LmsPrimitives';
import { MobileSchedule } from '@/components/lms/MobileSchedule';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Schedule | MentoraLM Learning' };

export default function SchedulePage() {
  return (
    <LmsBoundary
      load={async () => {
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
                title="Schedule"
                description="Classes for your eligible Batches."
              />
              <LiveClassList classes={classes} />
              <RecordingLibrary />
            </div>
            <div className="lms-mobile-surface">
              <MobileSchedule classes={classes} />
            </div>
          </>
        );
      }}
    />
  );
}
