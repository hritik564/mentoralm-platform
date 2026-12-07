import Link from 'next/link';
import { lmsHref } from '@/lib/platform/domains';
import { AcademicHome } from '@/components/lms/AcademicHome';
import { requireStudentIdentity } from '@/lib/auth/session';
import {
  getLmsIdentity,
  getLearningRepository,
  getDiscussions,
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
export const dynamic = 'force-dynamic';
export default async function LmsHome() {
  return (
    <LmsBoundary
      load={async () => {
        const user = await requireStudentIdentity();
        const student = await getCurrentStudent();
        const identity = await getLmsIdentity();
        const [courses, classes, discussion, registrationPending] =
          await Promise.all([
            (await getLearningRepository()).courses(),
            new LiveClasses(
              getDatabase(),
              student.id,
              undefined,
              clerkDirectory,
            ).list(),
            (await getDiscussions()).workspace(),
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
                discussions={
                  <LmsSectionCard
                    title="Recent discussions"
                    icon="chat"
                    action={
                      <Link href={lmsHref('/learn/discussions')}>
                        View all →
                      </Link>
                    }
                  >
                    {discussion.threads.length ? (
                      discussion.threads.slice(0, 3).map((t) => (
                        <p className="lms-home-thread" key={t.id}>
                          <Link href={lmsHref(`/learn/discussions/${t.id}`)}>
                            {t.title}
                          </Link>
                          {t.course.title}
                          {t.batch ? ` · ${t.batch.name}` : ''}
                        </p>
                      ))
                    ) : (
                      <p>No discussions in your courses yet.</p>
                    )}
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
                firstName={user.firstName}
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
