import { ProductButton } from '@/components/ui/ProductButton';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
import { lmsHref } from '@/lib/platform/domains';
import { mobileSessionCards } from '@/lib/lms/mobile-sessions';
import type { LearningCourse } from '@/lib/lms/learning';
import { LmsIcon } from './LmsPrimitives';

function scheduleTime(startsAt: string, timezone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(startsAt));
}

export function MobileLearnSessions({
  courses,
  recordingPlaybackAvailable,
}: {
  courses: LearningCourse[];
  recordingPlaybackAvailable: boolean;
}) {
  const sessions = mobileSessionCards(courses, recordingPlaybackAvailable);
  if (!sessions.length) {
    return (
      <section className="lms-mobile-session-cards" aria-label="Sessions">
        <div className="lms-mobile-card lms-mobile-empty-state">
          <p>Not available</p>
        </div>
      </section>
    );
  }

  return (
    <section className="lms-mobile-session-cards" aria-label="Sessions">
      {sessions.map((session) => {
        const statusTone =
          session.status === 'Completed'
            ? 'success'
            : session.status === 'Upcoming'
              ? 'warning'
              : 'neutral';
        return (
          <article
            className="lms-mobile-card lms-mobile-session-card"
            key={`${session.courseId}:${session.id}`}
            aria-labelledby={`mobile-session-title-${session.id}`}
          >
            <header className="lms-mobile-session-card__heading">
              <ProductIconTile
                size="medium"
                tone={session.status === 'Completed' ? 'cyan' : 'blue'}
              >
                <LmsIcon name="calendar" />
              </ProductIconTile>
              <div>
                <span className="lms-eyebrow">
                  {session.program
                    ? `${session.program} · ${session.courseTitle}`
                    : session.courseTitle}
                </span>
                <h3 id={`mobile-session-title-${session.id}`}>
                  <span>Session {String(session.number).padStart(2, '0')}</span>
                  <span>{session.title}</span>
                </h3>
              </div>
            </header>

            <div className="lms-mobile-session-card__meta">
              <span className={`lms-status lms-status--${statusTone}`}>
                {session.status}
              </span>
              {session.recordingState !== null && (
                <span className="lms-mobile-recording-state">
                  {session.recordingState === 'AVAILABLE'
                    ? 'Recording available'
                    : session.recordingState === 'UNAVAILABLE'
                      ? 'Not available'
                      : 'No published recording'}
                </span>
              )}
            </div>

            {session.schedules.length > 0 && (
              <ul className="lms-mobile-session-card__schedules">
                {session.schedules.map((schedule) => (
                  <li key={schedule.id}>
                    <span>{schedule.batch}</span>
                    <time dateTime={schedule.startsAt}>
                      {scheduleTime(schedule.startsAt, schedule.timezone)}{' '}
                      {schedule.timezone}
                    </time>
                  </li>
                ))}
              </ul>
            )}

            <ProductButton
              href={lmsHref(
                `/learn/courses/${session.courseId}/sessions/${session.id}`,
              )}
              variant="primary"
              size="medium"
              endIcon={<span aria-hidden="true">→</span>}
            >
              View Session
            </ProductButton>
          </article>
        );
      })}
    </section>
  );
}
