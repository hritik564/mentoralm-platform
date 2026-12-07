import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductButton } from '@/components/ui/ProductButton';
import { LearningResources } from '@/components/lms/LearningLists';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { SessionRecordingPlayer } from '@/components/lms/SessionRecordingPlayer';
import { getCurrentStudent } from '@/lib/student/session';
import { getDatabase } from '@/lib/db/client';
import { accessibleSessionRecordings } from '@/lib/admin/recordings';
import { getLearningRepository } from '@/lib/lms/services';
import { sessionScheduleLabels } from '@/lib/lms/session-presentation';
import { sessionState } from '@/lib/lms/presentation/session-state';
import { lmsHref } from '@/lib/platform/domains';

export default async function SessionPage({
  params,
}: {
  params: Promise<{ courseId: string; sectionId: string }>;
}) {
  const { courseId, sectionId } = await params;
  return (
    <LmsBoundary
      load={async () => {
        const repo = await getLearningRepository();
        const course = await repo.course(courseId);
        const index = course.sections.findIndex(
          (section) => section.id === sectionId,
        );
        if (index < 0) notFound();
        const section = course.sections[index];
        const liveSessionItemIds = section.items
          .filter((item) => item.type === 'LIVE_SESSION')
          .map((item) => item.id);
        const student = await getCurrentStudent();
        const [resources, recordingResult] = await Promise.all([
          repo.resources(courseId, sectionId),
          accessibleSessionRecordings(
            getDatabase(),
            student.id,
            courseId,
            sectionId,
            liveSessionItemIds,
          ),
        ]);
        const previous = course.sections[index - 1] || null;
        const next = course.sections[index + 1] || null;
        const sessionStatus = sessionState(section);
        const sessionStatusTone =
          sessionStatus === 'COMPLETED'
            ? 'success'
            : sessionStatus === 'UPCOMING'
              ? 'warning'
              : 'neutral';
        const scheduleLabels = sessionScheduleLabels(section.schedules || [], {
          liveFirst: section.hasLiveSession,
        });

        return (
          <div className="lms-session-page">
            <header className="lms-session-heading">
              <div>
                <Link
                  className="lms-back"
                  href={lmsHref(`/learn/courses/${course.id}`)}
                >
                  ← {course.title}
                </Link>
                <p className="lms-eyebrow">
                  Session {index + 1} of {course.sections.length}
                </p>
                <h1>{section.title}</h1>
              </div>
              <div className="lms-session-statuses" aria-label="Session status">
                <span className={`lms-status lms-status--${sessionStatusTone}`}>
                  {sessionStatus === 'COMPLETED'
                    ? 'Completed'
                    : sessionStatus === 'UPCOMING'
                      ? 'Upcoming'
                      : 'Unscheduled'}
                </span>
                {scheduleLabels.map((label, scheduleIndex) => (
                  <span
                    className="lms-status lms-status--warning"
                    key={`${label}-${scheduleIndex}`}
                  >
                    {label}
                  </span>
                ))}
              </div>
            </header>

            <SessionRecordingPlayer
              courseId={courseId}
              recordings={recordingResult.rows}
              playbackAvailable={recordingResult.playbackAvailable}
            />

            <section
              className="lms-session-description"
              aria-labelledby="lms-session-description-title"
            >
              <h2 id="lms-session-description-title">About This Session</h2>
              {section.description ? (
                <p className="lms-session-description__copy">
                  {section.description}
                </p>
              ) : (
                <p className="lms-session-description__copy">Not available</p>
              )}
              {section.schedules?.length ? (
                <ul className="lms-session-schedules">
                  {section.schedules.map((schedule) => (
                    <li key={schedule.id}>
                      <strong>{schedule.batch}</strong>
                      <time dateTime={schedule.startsAt}>
                        {new Date(schedule.startsAt).toLocaleString('en-GB', {
                          timeZone: schedule.timezone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        {schedule.timezone}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : null}
              <ProductButton
                href={lmsHref('/learn/schedule')}
                variant="secondary"
                size="medium"
                className="lms-session-schedule-action"
              >
                View class schedule
              </ProductButton>
            </section>

            <section
              className="lms-session-resources"
              aria-labelledby="lms-session-resources-title"
            >
              <header>
                <div>
                  <p className="lms-eyebrow">Session materials</p>
                  <h2 id="lms-session-resources-title">Resources</h2>
                </div>
              </header>
              <LearningResources
                resources={resources}
                emptyMessage="Not available"
                showFileNames
              />
            </section>

            <section
              className="lms-session-support"
              aria-labelledby="lms-session-support-title"
            >
              <div>
                <p className="lms-eyebrow">Need help?</p>
                <h2 id="lms-session-support-title">Contact Support</h2>
                <p>
                  Session-linked ticket context is not available yet. The Help
                  Center can handle general support requests.
                </p>
              </div>
              <ProductButton
                href={lmsHref('/learn/support')}
                variant="secondary"
                size="medium"
              >
                Open Help Center
              </ProductButton>
            </section>

            <nav
              className="lms-session-pagination"
              aria-label="Session navigation"
            >
              {previous ? (
                <ProductButton
                  href={lmsHref(
                    `/learn/courses/${course.id}/sessions/${previous.id}`,
                  )}
                  variant="outline"
                  size="medium"
                >
                  ← Previous Session
                </ProductButton>
              ) : (
                <span />
              )}
              {next ? (
                <ProductButton
                  href={lmsHref(
                    `/learn/courses/${course.id}/sessions/${next.id}`,
                  )}
                  variant="primary"
                  size="medium"
                >
                  Next Session →
                </ProductButton>
              ) : (
                <span />
              )}
            </nav>
          </div>
        );
      }}
    />
  );
}
