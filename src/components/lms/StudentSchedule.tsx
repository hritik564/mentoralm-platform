'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { ProductButton } from '@/components/ui/ProductButton';
import { LmsPageHeader } from '@/components/lms/LmsPrimitives';
import { LiveClassJoinAction } from '@/components/lms/LiveClassList';
import { lmsHref } from '@/lib/platform/domains';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';

type ScheduleTab = 'upcoming' | 'past';

export function StudentSchedule({ classes }: { classes: Classes }) {
  const [tab, setTab] = useState<ScheduleTab>('upcoming');
  const upcoming = classes.filter((session) => session.state !== 'Completed');
  const past = classes.filter((session) => session.state === 'Completed');
  const selected = tab === 'upcoming' ? upcoming : past;
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  function selectTab(next: ScheduleTab, focus = false) {
    setTab(next);
    if (focus) tabs.current[next === 'upcoming' ? 0 : 1]?.focus();
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      selectTab(tab === 'upcoming' ? 'past' : 'upcoming', true);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      selectTab(event.key === 'Home' ? 'upcoming' : 'past', true);
    }
  }

  return (
    <div className="lms-student-schedule">
      <LmsPageHeader title="Schedule" />
      <div
        className="lms-student-schedule-tabs"
        role="tablist"
        aria-label="Sessions"
      >
        {(
          [
            ['upcoming', 'Upcoming Sessions', upcoming.length],
            ['past', 'Past Sessions', past.length],
          ] as const
        ).map(([key, label, count], index) => (
          <button
            aria-controls="lms-student-schedule-panel"
            aria-selected={tab === key}
            id={`lms-student-schedule-tab-${key}`}
            key={key}
            onClick={() => selectTab(key)}
            onKeyDown={onTabKeyDown}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            role="tab"
            tabIndex={tab === key ? 0 : -1}
            type="button"
          >
            {label}
            <span aria-label={`${count} sessions`}>{count}</span>
          </button>
        ))}
      </div>
      <section
        aria-labelledby={`lms-student-schedule-tab-${tab}`}
        className="lms-student-schedule-panel"
        id="lms-student-schedule-panel"
        role="tabpanel"
        tabIndex={0}
      >
        {selected.length ? (
          <div className="lms-student-schedule-grid">
            {selected.map((session) => (
              <article className="lms-student-session-card" key={session.id}>
                <div className="lms-student-session-card__top">
                  <span className="lms-student-session-card__course">
                    {session.course}
                  </span>
                  <span
                    className={`lms-student-session-state lms-student-session-state--${session.state.toLowerCase()}`}
                  >
                    {session.state}
                  </span>
                </div>
                <h2>{session.title}</h2>
                <dl className="lms-student-session-details">
                  <div>
                    <dt>Batch</dt>
                    <dd>{session.batch}</dd>
                  </div>
                  <div>
                    <dt>Instructor</dt>
                    <dd>{session.instructor}</dd>
                  </div>
                  <div>
                    <dt>Date &amp; time</dt>
                    <dd>
                      <time dateTime={session.startsAt}>
                        {new Date(session.startsAt).toLocaleString('en-GB', {
                          timeZone: session.timezone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </time>
                    </dd>
                  </div>
                </dl>
                <div className="lms-student-session-card__actions">
                  {tab === 'upcoming' ? (
                    <>
                      <p className="lms-student-join-status">
                        {session.canJoin
                          ? 'Join is available'
                          : 'Join opens soon'}
                      </p>
                      <LiveClassJoinAction item={session} />
                    </>
                  ) : session.recordingAvailable && session.sectionId ? (
                    <ProductButton
                      href={lmsHref(
                        `/learn/courses/${session.courseId}/sessions/${session.sectionId}`,
                      )}
                      size="small"
                      variant="secondary"
                    >
                      Watch recording
                    </ProductButton>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="lms-student-schedule-empty" role="status">
            <span
              aria-hidden="true"
              className="lms-student-schedule-empty__icon"
            >
              ◷
            </span>
            <h2>
              {tab === 'upcoming'
                ? 'No sessions scheduled'
                : 'No past sessions yet'}
            </h2>
            <p>
              {tab === 'upcoming'
                ? 'Stay tuned! Your schedule will be posted soon.'
                : 'Your completed sessions will appear here.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
