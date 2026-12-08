import { clerkDirectory } from '@/lib/admin/directory';
import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import { LiveClasses } from '@/lib/lms/live-classes';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { StudentSchedule } from '@/components/lms/StudentSchedule';
import { configuredRecordingStore } from '@/lib/admin/recordings';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Schedule | MentoraLM Learning' };

export default function SchedulePage() {
  return (
    <LmsBoundary
      load={async () => {
        const store = configuredRecordingStore();
        const classes = await new LiveClasses(
          getDatabase(),
          (await getCurrentStudent()).id,
          undefined,
          clerkDirectory,
        ).listForSchedule(store?.name || null);
        return <StudentSchedule classes={classes} />;
      }}
    />
  );
}
