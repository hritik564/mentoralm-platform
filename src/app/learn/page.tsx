import Link from 'next/link';
import { lmsHref } from '@/lib/platform/domains';
import { AcademicHome } from '@/components/lms/AcademicHome';
import { requireStudentIdentity } from '@/lib/auth/session';
import {
  getLmsIdentity,
  getLearningRepository,
  getAcademics,
} from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LmsIdentity, BatchList } from '@/components/lms/LmsViews';
import { LmsSectionCard } from '@/components/lms/LmsPrimitives';
import { LiveClasses } from '@/lib/lms/live-classes';
import { nextLiveClass } from '@/lib/lms/student-dashboard';
import { getDatabase } from '@/lib/db/client';
import { getCurrentStudent } from '@/lib/student/session';
import { clerkDirectory } from '@/lib/admin/directory';
import { SchoolRegistration } from '@/lib/school-registration/student';
import { websiteHref } from '@/lib/platform/domains';
import { LmsHomeHighlights } from '@/components/lms/LmsHomeHighlights';
import { MobileLmsHome } from '@/components/lms/MobileLmsHome';
import { entitledStudentWhere } from '@/lib/lms/entitlement';
import { StudentError } from '@/lib/student/errors';
import { canEnterStudentLmsHome } from '@/lib/lms/home-access';
export const dynamic = 'force-dynamic';
export default async function LmsHome() {
  return (
    <LmsBoundary
      load={async () => {
        const user = await requireStudentIdentity();
        const student = await getCurrentStudent();
        const database = getDatabase();
        const account = await database.user.findUnique({
          where: { id: student.id },
          select: { role: true, lmsAccessOverride: true },
        });
        if (
          !account ||
          !canEnterStudentLmsHome({
            role: account.role,
            lmsAccessOverride: account.lmsAccessOverride,
          })
        )
          throw new StudentError('FORBIDDEN');
        const hasLearningAccess = Boolean(
          await database.user.findFirst({
            where: entitledStudentWhere(student.id),
            select: { id: true },
          }),
        );
        if (!hasLearningAccess) {
          const registrationPending = await new SchoolRegistration(
            database,
          ).hasPendingStudentApplication(student.id);
          return (
            <>
              <div className="lms-b-desktop-tablet">
                <div className="lms-heading">
                  <div>
                    <h1>
                      Welcome
                      {user.firstName ? `, ${user.firstName}` : ''}.
                    </h1>
                    <p>Your learning space is ready.</p>
                  </div>
                </div>
                <section
                  className="lms-panel lms-home-empty"
                  aria-labelledby="lms-home-empty-title"
                >
                  <h2 id="lms-home-empty-title">No courses yet</h2>
                  <p>
                    Courses and classes will appear here when learning access
                    and enrollment are active.
                  </p>
                  <Link
                    className="lms-action lms-action--secondary"
                    href={websiteHref('/dashboard/support')}
                  >
                    Contact Support →
                  </Link>
                </section>
              </div>
              <div className="lms-b-mobile-legacy">
                <MobileLmsHome
                  courses={[]}
                  nextClass={null}
                  tasks={[]}
                  hasLearningAccess={false}
                />
                {registrationPending && (
                  <aside className="lms-registration-notice" aria-live="polite">
                    <strong>
                      Your school registration is awaiting review.
                    </strong>
                    <Link href={websiteHref('/school-registration')}>
                      View registration →
                    </Link>
                  </aside>
                )}
              </div>
            </>
          );
        }
        const identity = await getLmsIdentity();
        const [courses, classes, registrationPending] = await Promise.all([
          (await getLearningRepository()).courses(),
          new LiveClasses(
            getDatabase(),
            student.id,
            undefined,
            clerkDirectory,
          ).list(),
          new SchoolRegistration(getDatabase()).hasPendingStudentApplication(
            student.id,
          ),
        ]);
        const nextClass = nextLiveClass(classes);
        const tasks = await (await getAcademics()).assignments.list();
        return (
          <>
            <div className="lms-b-desktop-tablet">
              <div className="lms-heading">
                <div>
                  <h1>
                    Welcome
                    {user.firstName && (
                      <>
                        ,{' '}
                        <span className="lms-welcome-name">
                          {user.firstName}
                        </span>
                      </>
                    )}
                    .
                  </h1>
                  <p>Your next class, courses and sessions.</p>
                </div>
                <LmsIdentity user={user} identity={identity} />
              </div>
              {registrationPending && (
                <aside className="lms-registration-notice" aria-live="polite">
                  <div>
                    <strong>
                      Your school registration is awaiting review.
                    </strong>
                    <p>
                      This application does not indicate enrollment or change
                      your current learning access.
                    </p>
                  </div>
                  <Link href={websiteHref('/school-registration')}>
                    View registration →
                  </Link>
                </aside>
              )}
              <LmsHomeHighlights courses={courses} nextClass={nextClass} />
              <AcademicHome
                batches={
                  <LmsSectionCard title="Your batches" icon="learn">
                    <BatchList batches={identity.batches} />
                  </LmsSectionCard>
                }
                support={
                  <LmsSectionCard title="Need help?" icon="support">
                    <p>
                      Get help with learning access, coursework or your account.
                    </p>
                    <Link
                      className="lms-action lms-action--secondary"
                      href={lmsHref('/learn/support')}
                    >
                      Contact Support →
                    </Link>
                  </LmsSectionCard>
                }
              />
            </div>
            <div className="lms-b-mobile-legacy">
              <MobileLmsHome
                courses={courses}
                nextClass={nextClass}
                tasks={tasks}
              />
              {registrationPending && (
                <aside className="lms-registration-notice" aria-live="polite">
                  <strong>Your school registration is awaiting review.</strong>
                  <Link href={websiteHref('/school-registration')}>
                    View registration →
                  </Link>
                </aside>
              )}
            </div>
          </>
        );
      }}
    />
  );
}
