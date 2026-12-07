'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LearningCourse } from '@/lib/lms/learning';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
import { learningItemHref, lmsHref } from '@/lib/platform/domains';
import { LiveClassList } from './LiveClassList';
import { LmsIcon, LmsStatusBadge } from './LmsPrimitives';

type Recording = {
  sessionId: string;
  courseId: string;
  itemId: string;
  title: string;
  courseTitle: string;
  batch: string;
  batchCode: string;
  startsAt: string;
  recordingTitle: string | null;
};
type RecordingPage = {
  rows: Recording[];
  playbackAvailable: boolean;
  nextOffset: number | null;
  historyLimitReached?: boolean;
};

function RecordingsPreview() {
  const [state, setState] = useState<{
    loading: boolean;
    page: RecordingPage | null;
    error: string;
  }>({ loading: true, page: null, error: '' });
  const [desktopLayout, setDesktopLayout] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 601px)');
    const update = () => setDesktopLayout(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!desktopLayout) return;
    const controller = new AbortController();
    fetch('/api/lms/recordings?offset=0', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const page = (await response.json()) as RecordingPage & {
          error?: string;
        };
        if (!response.ok)
          throw new Error(page.error || 'Recordings are unavailable.');
        setState({ loading: false, page, error: '' });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setState({
            loading: false,
            page: null,
            error:
              reason instanceof Error
                ? reason.message
                : 'Recordings are unavailable.',
          });
      });
    return () => controller.abort();
  }, [desktopLayout]);

  if (!desktopLayout) return null;

  const recording = state.page?.rows[0];
  return (
    <section className="lms-b-card" aria-labelledby="lms-b-recordings-title">
      <header className="lms-b-card-heading">
        <span className="lms-b-icon lms-b-icon--coral">
          <LmsIcon name="video" />
        </span>
        <div>
          <h2 id="lms-b-recordings-title">Recordings</h2>
          <p>Published sessions</p>
        </div>
      </header>
      {state.loading ? (
        <p role="status">Loading recordings…</p>
      ) : state.error ? (
        <p role="alert">{state.error}</p>
      ) : !state.page?.playbackAvailable ? (
        <p>Private recording playback is not configured.</p>
      ) : recording ? (
        <div className="lms-b-recording-summary">
          <span className="lms-b-eyebrow">{recording.courseTitle}</span>
          <strong>{recording.recordingTitle || recording.title}</strong>
          <span>{recording.batch}</span>
          <Link
            className="lms-b-action"
            href={`${lmsHref('/learn/lectures')}#recording-library`}
          >
            Watch recording <span aria-hidden="true">→</span>
          </Link>
          {state.page.nextOffset !== null && (
            <span className="lms-b-meta">More recordings are available.</span>
          )}
          {state.page.historyLimitReached && (
            <span className="lms-b-meta">
              The searchable history limit was reached.
            </span>
          )}
        </div>
      ) : (
        <p>No published recordings are currently available.</p>
      )}
    </section>
  );
}

export function LmsHomeHighlights({
  courses,
  nextClass,
}: {
  courses: LearningCourse[];
  nextClass: Classes[number] | null;
}) {
  const continueCourse = courses.find((course) => course.progress.nextItem),
    learningTarget = continueCourse?.progress.nextItem;

  return (
    <div className="lms-checkpoint-b lms-b-home-grid">
      <section
        className="lms-b-card lms-b-card--featured"
        aria-labelledby="lms-b-continue-title"
      >
        <header className="lms-b-card-heading">
          <span className="lms-b-icon lms-b-icon--blue">
            <LmsIcon name="lesson" />
          </span>
          <div>
            <h2 id="lms-b-continue-title">Continue Learning</h2>
            <p>Your next course activity</p>
          </div>
        </header>
        {continueCourse && learningTarget ? (
          <div className="lms-b-continue-summary">
            <span className="lms-b-eyebrow">
              {continueCourse.program || 'My course'}
            </span>
            <h3>{continueCourse.title}</h3>
            <p>{learningTarget.title}</p>
            {continueCourse.progress.percentage !== null && (
              <div className="lms-b-progress">
                <progress
                  aria-label={`${continueCourse.title} progress`}
                  max="100"
                  value={continueCourse.progress.percentage}
                />
                <span>{continueCourse.progress.percentage}%</span>
              </div>
            )}
            <Link
              className="lms-b-action"
              href={learningItemHref(continueCourse.id, learningTarget)}
              prefetch={false}
            >
              Continue <span aria-hidden="true">→</span>
            </Link>
          </div>
        ) : (
          <div className="lms-b-empty">
            <p>No course activity is available yet.</p>
            <Link className="lms-b-action" href={lmsHref('/learn/lectures')}>
              Explore courses <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </section>

      <section className="lms-b-card" aria-labelledby="lms-b-next-class-title">
        <header className="lms-b-card-heading">
          <span className="lms-b-icon lms-b-icon--gold">
            <LmsIcon name="attendance" />
          </span>
          <div>
            <h2 id="lms-b-next-class-title">Next Class</h2>
            <p>For your eligible Batch</p>
          </div>
        </header>
        {nextClass ? (
          <LiveClassList classes={[nextClass]} featured />
        ) : (
          <div className="lms-b-empty">
            <p>No upcoming class scheduled.</p>
            <Link
              className="lms-b-action"
              href={`${lmsHref('/learn/lectures')}#live-classes`}
            >
              View class schedule <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </section>

      <RecordingsPreview />

      <section className="lms-b-card" aria-labelledby="lms-b-courses-title">
        <header className="lms-b-card-heading">
          <span className="lms-b-icon lms-b-icon--cyan">
            <LmsIcon name="learn" />
          </span>
          <div>
            <h2 id="lms-b-courses-title">My Courses</h2>
            <p>
              {courses.length} enrolled course{courses.length === 1 ? '' : 's'}
            </p>
          </div>
        </header>
        {courses.length ? (
          <ul className="lms-b-course-list">
            {courses.slice(0, 4).map((course) => (
              <li key={course.id}>
                <Link
                  href={lmsHref(`/learn/courses/${course.id}`)}
                  prefetch={false}
                >
                  <strong>{course.title}</strong>
                  <span>{course.program || 'Course'}</span>
                </Link>
                {course.progress.percentage !== null && (
                  <LmsStatusBadge
                    status={`${course.progress.percentage}% complete`}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>No enrolled courses with learning access yet.</p>
        )}
        <Link className="lms-b-action" href={lmsHref('/learn/lectures')}>
          View all courses <span aria-hidden="true">→</span>
        </Link>
      </section>
    </div>
  );
}
