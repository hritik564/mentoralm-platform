'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LearningCourse } from '@/lib/lms/learning';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
import { learningItemHref, lmsHref } from '@/lib/platform/domains';
import { LiveClassList } from './LiveClassList';
import { LmsIcon, LmsStatusBadge } from './LmsPrimitives';
import { ProductButton } from '@/components/ui/ProductButton';
import { ProductCardHeading } from '@/components/ui/ProductCardHeading';
import { ProductIconTile } from '@/components/ui/ProductIconTile';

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
      <ProductCardHeading
        className="lms-b-card-heading"
        title="Recordings"
        titleId="lms-b-recordings-title"
        description="Published sessions"
        icon={
          <ProductIconTile className="lms-b-icon" tone="coral" size="large">
            <LmsIcon name="video" />
          </ProductIconTile>
        }
      />
      {state.loading ? (
        <p role="status">Loading recordings…</p>
      ) : state.error ? (
        <p role="alert">{state.error}</p>
      ) : !state.page?.playbackAvailable ? (
        <p>Recording playback isn’t available yet.</p>
      ) : recording ? (
        <div className="lms-b-recording-summary">
          <span className="lms-b-eyebrow">{recording.courseTitle}</span>
          <strong>{recording.recordingTitle || recording.title}</strong>
          <span>{recording.batch}</span>
          <ProductButton
            href={`${lmsHref('/learn/lectures')}#recording-library`}
            size="medium"
            endIcon={<span>→</span>}
          >
            Watch recording
          </ProductButton>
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
        <ProductCardHeading
          className="lms-b-card-heading"
          title="Continue Learning"
          titleId="lms-b-continue-title"
          description="Your next course activity"
          icon={
            <ProductIconTile className="lms-b-icon" tone="blue" size="large">
              <LmsIcon name="lesson" />
            </ProductIconTile>
          }
        />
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
            <ProductButton
              href={learningItemHref(continueCourse.id, learningTarget)}
              endIcon={<span>→</span>}
            >
              Continue
            </ProductButton>
          </div>
        ) : (
          <div className="lms-b-empty">
            <p>No course activity is available yet.</p>
            <ProductButton
              href={lmsHref('/learn/lectures')}
              endIcon={<span>→</span>}
            >
              Explore courses
            </ProductButton>
          </div>
        )}
      </section>

      <section className="lms-b-card" aria-labelledby="lms-b-next-class-title">
        <ProductCardHeading
          className="lms-b-card-heading"
          title="Next Class"
          titleId="lms-b-next-class-title"
          icon={
            <ProductIconTile className="lms-b-icon" tone="gold" size="large">
              <LmsIcon name="attendance" />
            </ProductIconTile>
          }
        />
        {nextClass ? (
          <LiveClassList classes={[nextClass]} featured />
        ) : (
          <div className="lms-b-empty">
            <p>No upcoming class scheduled.</p>
            <ProductButton
              href={`${lmsHref('/learn/lectures')}#live-classes`}
              endIcon={<span>→</span>}
            >
              View class schedule
            </ProductButton>
          </div>
        )}
      </section>

      <RecordingsPreview />

      <section className="lms-b-card" aria-labelledby="lms-b-courses-title">
        <ProductCardHeading
          className="lms-b-card-heading"
          title="My Courses"
          titleId="lms-b-courses-title"
          description={`${courses.length} enrolled course${courses.length === 1 ? '' : 's'}`}
          icon={
            <ProductIconTile className="lms-b-icon" tone="cyan" size="large">
              <LmsIcon name="learn" />
            </ProductIconTile>
          }
        />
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
        <ProductButton
          href={lmsHref('/learn/lectures')}
          endIcon={<span>→</span>}
        >
          View all courses
        </ProductButton>
      </section>
    </div>
  );
}
