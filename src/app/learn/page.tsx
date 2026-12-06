import Link from 'next/link';
import { requireStudentIdentity } from '@/lib/auth/session';
import { getLearningRepository, getAcademics } from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LiveClasses } from '@/lib/lms/live-classes';
import { StudentHomeDashboard } from '@/components/lms/StudentHomeDashboard';
import { getDatabase } from '@/lib/db/client';
import { getCurrentStudent } from '@/lib/student/session';
import { clerkDirectory } from '@/lib/admin/directory';
import { SchoolRegistration } from '@/lib/school-registration/student';
import { websiteHref } from '@/lib/platform/domains';
import { accessiblePublishedRecordings } from '@/lib/admin/recordings';
export const dynamic = 'force-dynamic';
export default async function LmsHome() {
  return (
    <LmsBoundary
      load={async () => {
        const user = await requireStudentIdentity();
        const student = await getCurrentStudent();
        const db = getDatabase();
        const [
          courses,
          classes,
          assignments,
          recordingPage,
          registrationPending,
        ] = await Promise.all([
          (await getLearningRepository()).courses(),
          new LiveClasses(db, student.id, undefined, clerkDirectory).list(),
          (await getAcademics()).assignments.list(),
          accessiblePublishedRecordings(db, student.id),
          new SchoolRegistration(db).hasPendingStudentApplication(student.id),
        ]);
        return (
          <>
            {registrationPending && (
              <aside className="lms-registration-notice" aria-live="polite">
                <div>
                  <strong>Your school registration is awaiting review.</strong>
                  <p>
                    This application does not indicate enrollment or change your
                    current learning access.
                  </p>
                </div>
                <Link href={websiteHref('/school-registration')}>
                  View registration →
                </Link>
              </aside>
            )}
            <StudentHomeDashboard
              firstName={user.firstName}
              classes={classes}
              courses={courses}
              assignments={assignments}
              recordings={recordingPage.rows}
              playbackAvailable={recordingPage.playbackAvailable}
            />
          </>
        );
      }}
    />
  );
}
