'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LearningCourse } from '@/lib/lms/learning';
import type { LiveClassList } from '@/lib/lms/live-classes';
import type { StudentHomeAction } from '@/lib/lms/student-dashboard';
import { studentHomeAction } from '@/lib/lms/student-dashboard';
import { learningItemHref, lmsHref } from '@/lib/platform/domains';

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
type Assignment = {
  id: string;
  title: string;
  courseId: string;
  course: string;
  dueAt: string | null;
  status: string;
};

function focusMode(active: boolean) {
  window.dispatchEvent(
    new CustomEvent('lms:focus-mode', { detail: { active } }),
  );
}

export function StudentHomeDashboard({
  firstName,
  classes,
  courses,
  recordings,
  playbackAvailable,
  assignments,
}: {
  firstName?: string | null;
  classes: LiveClassList;
  courses: LearningCourse[];
  recordings: Recording[];
  playbackAvailable: boolean;
  assignments: Assignment[];
}) {
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const action = studentHomeAction(
    classes,
    recordings,
    courses,
  ) as StudentHomeAction;
  const liveOrUpcoming = classes
    .filter((item) => item.state !== 'Completed')
    .slice(0, 3);
  const pending = assignments.filter((item) =>
    ['NOT_SUBMITTED', 'CHANGES_REQUESTED'].includes(item.status),
  );

  useEffect(() => {
    focusMode(Boolean(playing));
    return () => focusMode(false);
  }, [playing]);

  async function join(classId: string) {
    setJoining(true);
    setMessage('');
    try {
      const response = await fetch(
        `/api/lms/live-classes/${encodeURIComponent(classId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          cache: 'no-store',
        },
      );
      const result = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !result.url)
        throw new Error(result.error || 'Class access is unavailable.');
      window.location.assign(result.url);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Class access is unavailable.',
      );
    } finally {
      setJoining(false);
    }
  }

  const featured =
    action.kind === 'join'
      ? classes.find((item) => item.id === action.classId)
      : action.kind === 'details'
        ? classes.find((item) => item.id === action.classId)
        : undefined;
  const featuredRecording =
    action.kind === 'recording'
      ? recordings.find((item) => item.sessionId === action.sessionId)
      : undefined;

  return (
    <div className="student-home">
      <header className="student-home-welcome">
        <div>
          <span className="student-home-kicker">YOUR LEARNING SPACE</span>
          <h1>Welcome{firstName ? `, ${firstName}` : ''}</h1>
          <p>Your next step, in one place.</p>
        </div>
        <Link
          className="student-home-all-courses"
          href={lmsHref('/learn/lectures')}
        >
          Browse learning <span aria-hidden="true">↗</span>
        </Link>
      </header>

      <section
        className="student-home-hero"
        aria-labelledby="student-home-next"
      >
        <div className="student-home-hero-copy">
          <span className="student-home-kicker">
            {action.kind === 'join'
              ? 'HAPPENING NOW'
              : action.kind === 'details'
                ? 'UP NEXT'
                : action.kind === 'recording'
                  ? 'RECENTLY AVAILABLE'
                  : 'KEEP LEARNING'}
          </span>
          <h2 id="student-home-next">
            {featured
              ? featured.title
              : featuredRecording
                ? featuredRecording.recordingTitle || featuredRecording.title
                : action.kind === 'course'
                  ? 'Pick up where you left off'
                  : 'Find your next course'}
          </h2>
          {featured ? (
            <p>
              {featured.course} · {featured.batch} ({featured.batchCode})
            </p>
          ) : featuredRecording ? (
            <p>
              {featuredRecording.courseTitle} · {featuredRecording.batch}
            </p>
          ) : action.kind === 'course' ? (
            <p>Continue building momentum in your enrolled course.</p>
          ) : (
            <p>Explore the courses and lessons available to you.</p>
          )}
          {featured && (
            <p className="student-home-time">
              <time dateTime={featured.startsAt}>
                {new Date(featured.startsAt).toLocaleString('en-GB', {
                  timeZone: featured.timezone,
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>{' '}
              · {featured.timezone}
            </p>
          )}
          <p role="status" aria-live="polite" className="student-home-status">
            {message}
          </p>
          {action.kind === 'join' && (
            <button
              className="student-home-primary-action"
              type="button"
              disabled={joining}
              onClick={() => join(action.classId)}
            >
              {joining ? 'Connecting…' : 'Join Class'}
              <span aria-hidden="true">→</span>
            </button>
          )}
          {action.kind === 'details' && (
            <Link
              className="student-home-primary-action"
              href={`${lmsHref('/learn/lectures')}#live-classes`}
            >
              View Details <span aria-hidden="true">→</span>
            </Link>
          )}
          {action.kind === 'recording' &&
            featuredRecording &&
            (playbackAvailable ? (
              playing === featuredRecording.sessionId ? (
                <button
                  className="student-home-secondary-action"
                  type="button"
                  onClick={() => setPlaying(null)}
                >
                  Close recording
                </button>
              ) : (
                <button
                  className="student-home-primary-action"
                  type="button"
                  onClick={() => setPlaying(featuredRecording.sessionId)}
                >
                  Watch Recording <span aria-hidden="true">→</span>
                </button>
              )
            ) : (
              <p>
                Private recording playback is not configured in this
                environment.
              </p>
            ))}
          {action.kind === 'course' && (
            <Link
              className="student-home-primary-action"
              href={lmsHref(`/learn/courses/${action.courseId}`)}
            >
              Continue Learning <span aria-hidden="true">→</span>
            </Link>
          )}
          {action.kind === 'explore' && (
            <Link
              className="student-home-primary-action"
              href={lmsHref('/learn/lectures')}
            >
              Explore Courses <span aria-hidden="true">→</span>
            </Link>
          )}
          {featuredRecording && playing === featuredRecording.sessionId && (
            <div className="student-home-player">
              <video
                controls
                preload="none"
                playsInline
                aria-label={`Recording for ${featuredRecording.title}`}
                src={`/api/lms/recordings/${encodeURIComponent(featuredRecording.sessionId)}?course=${encodeURIComponent(featuredRecording.courseId)}&item=${encodeURIComponent(featuredRecording.itemId)}`}
              />
            </div>
          )}
        </div>
        <div className="student-home-hero-mark" aria-hidden="true">
          <span className="student-home-orbit student-home-orbit--one" />
          <span className="student-home-orbit student-home-orbit--two" />
          <span className="student-home-spark">✦</span>
          <span className="student-home-mark">M</span>
        </div>
      </section>

      <div className="student-home-grid">
        <section
          className="student-home-card student-home-schedule"
          aria-labelledby="student-home-schedule"
        >
          <div className="student-home-card-heading">
            <div>
              <span className="student-home-kicker">STAY IN SYNC</span>
              <h2 id="student-home-schedule">Your schedule</h2>
            </div>
            <Link href={`${lmsHref('/learn/lectures')}#live-classes`}>
              Full schedule →
            </Link>
          </div>
          {liveOrUpcoming.length ? (
            <ul className="student-home-list student-home-schedule-list">
              {liveOrUpcoming.map((item) => (
                <li key={item.id}>
                  <span
                    className={`student-home-live-dot${item.state === 'Live' ? ' is-live' : ''}`}
                  />
                  <div>
                    <strong>{item.title}</strong>
                    <small>
                      {item.course} ·{' '}
                      {new Date(item.startsAt).toLocaleString('en-GB', {
                        timeZone: item.timezone,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </small>
                  </div>
                  <span className="student-home-state">{item.state}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="student-home-empty">
              No upcoming classes are scheduled for your eligible Batches.
            </p>
          )}
        </section>

        <section
          className="student-home-card"
          aria-labelledby="student-home-tasks"
        >
          <div className="student-home-card-heading">
            <div>
              <span className="student-home-kicker">ONE STEP AT A TIME</span>
              <h2 id="student-home-tasks">Tasks to continue</h2>
            </div>
            <Link href={lmsHref('/learn/assignments')}>All tasks →</Link>
          </div>
          {pending.length ? (
            <ul className="student-home-list">
              {pending.slice(0, 3).map((item) => (
                <li key={item.id}>
                  <span className="student-home-task-icon" aria-hidden="true">
                    ↗
                  </span>
                  <Link
                    href={learningItemHref(item.courseId, {
                      id: item.id,
                      type: 'ASSIGNMENT',
                    })}
                  >
                    <strong>{item.title}</strong>
                    <small>
                      {item.course}
                      {item.dueAt
                        ? ` · Due ${new Date(item.dueAt).toLocaleDateString('en-GB')}`
                        : ''}
                    </small>
                  </Link>
                  <span className="student-home-state">
                    {item.status === 'CHANGES_REQUESTED' ? 'Revision' : 'To do'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="student-home-empty">
              You’re all caught up on published assignments.
            </p>
          )}
        </section>

        <section
          className="student-home-card student-home-courses"
          aria-labelledby="student-home-courses-title"
        >
          <div className="student-home-card-heading">
            <div>
              <span className="student-home-kicker">YOUR LEARNING</span>
              <h2 id="student-home-courses-title">My courses</h2>
            </div>
            <Link href={lmsHref('/learn/lectures')}>View all →</Link>
          </div>
          {courses.length ? (
            <div className="student-home-course-grid">
              {courses.slice(0, 4).map((course, index) => (
                <Link
                  className="student-home-course"
                  href={lmsHref(`/learn/courses/${course.id}`)}
                  key={course.id}
                >
                  <span
                    className={`student-home-course-number tone-${index % 4}`}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="student-home-course-copy">
                    <small>{course.program || 'COURSE'}</small>
                    <strong>{course.title}</strong>
                    <span>
                      {course.progress.completedItems} of{' '}
                      {course.progress.requiredItems || '—'} required items
                      complete
                    </span>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="student-home-empty">
              Your enrolled courses will appear here when they’re ready.
            </p>
          )}
        </section>

        {recordings.length > 0 && action.kind !== 'recording' && (
          <section
            className="student-home-card student-home-recordings"
            aria-labelledby="student-home-recordings-title"
          >
            <div className="student-home-card-heading">
              <div>
                <span className="student-home-kicker">REVISIT A SESSION</span>
                <h2 id="student-home-recordings-title">Recent recordings</h2>
              </div>
              <Link
                href={`${lmsHref('/learn/lectures')}#recording-library-title`}
              >
                All recordings →
              </Link>
            </div>
            <ul className="student-home-list">
              {recordings.slice(0, 2).map((recording) => (
                <li key={recording.sessionId}>
                  <span className="student-home-task-icon" aria-hidden="true">
                    ▶
                  </span>
                  <div>
                    <strong>
                      {recording.recordingTitle || recording.title}
                    </strong>
                    <small>
                      {recording.courseTitle} · {recording.batch}
                    </small>
                  </div>
                  {playbackAvailable && (
                    <button
                      type="button"
                      className="student-home-text-action"
                      onClick={() => setPlaying(recording.sessionId)}
                    >
                      Watch
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {playing &&
              recordings.find((item) => item.sessionId === playing) && (
                <div className="student-home-player">
                  <video
                    controls
                    preload="none"
                    playsInline
                    aria-label={`Recording for ${recordings.find((item) => item.sessionId === playing)!.title}`}
                    src={`/api/lms/recordings/${encodeURIComponent(playing)}?course=${encodeURIComponent(recordings.find((item) => item.sessionId === playing)!.courseId)}&item=${encodeURIComponent(recordings.find((item) => item.sessionId === playing)!.itemId)}`}
                  />
                  <button
                    className="student-home-secondary-action"
                    type="button"
                    onClick={() => setPlaying(null)}
                  >
                    Close player
                  </button>
                </div>
              )}
          </section>
        )}
      </div>
    </div>
  );
}
