'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
import { lmsHref } from '@/lib/platform/domains';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
import { LmsIcon } from './LmsPrimitives';
import { LiveClassList } from './LiveClassList';

export function MobileSchedule({ classes }: { classes: Classes }) {
  const [tab, setTab] = useState<'upcoming' | 'completed'>('upcoming');
  const upcoming = classes.filter((item) => item.state !== 'Completed');
  const completed = classes.filter((item) => item.state === 'Completed');
  const next = upcoming[0];
  const displayed = tab === 'upcoming' ? upcoming : completed;
  return (
    <section
      className="lms-mobile-schedule"
      aria-labelledby="mobile-schedule-title"
    >
      <header className="lms-mobile-greeting">
        <span className="lms-eyebrow">Your classes</span>
        <h1 id="mobile-schedule-title">Schedule</h1>
        <p>Upcoming and completed classes for your Batches.</p>
      </header>
      <section
        className="lms-mobile-card lms-mobile-next-class"
        aria-labelledby="mobile-schedule-next"
      >
        <div className="lms-mobile-card-heading">
          <ProductIconTile size="medium" tone="gold">
            <LmsIcon name="calendar" />
          </ProductIconTile>
          <div>
            <h2 id="mobile-schedule-next">Next Class</h2>
            <span>{next ? next.state : 'No class scheduled'}</span>
          </div>
        </div>
        {next ? (
          <LiveClassList classes={[next]} featured />
        ) : (
          <p className="lms-mobile-empty">
            Your eligible Batch classes will appear here.
          </p>
        )}
      </section>
      <div className="lms-mobile-schedule-tabs" aria-label="Class status">
        <button
          type="button"
          aria-pressed={tab === 'upcoming'}
          onClick={() => setTab('upcoming')}
        >
          Upcoming <span>{upcoming.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={tab === 'completed'}
          onClick={() => setTab('completed')}
        >
          Completed <span>{completed.length}</span>
        </button>
      </div>
      {displayed.length ? (
        <div className="lms-mobile-class-list">
          {displayed.map((item) => (
            <article className="lms-mobile-card" key={item.id}>
              <div className="lms-mobile-class-heading">
                <ProductIconTile
                  size="small"
                  tone={item.state === 'Completed' ? 'cyan' : 'blue'}
                >
                  <LmsIcon name="calendar" />
                </ProductIconTile>
                <span className="lms-mobile-session-state">{item.state}</span>
              </div>
              <span className="lms-eyebrow">
                {item.course} · {item.batch}
              </span>
              <h2>{item.title}</h2>
              <p>{item.curriculumSession || item.instructor}</p>
              <time dateTime={item.startsAt}>
                {new Date(item.startsAt).toLocaleString('en-GB', {
                  timeZone: item.timezone,
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}{' '}
                · {item.timezone}
              </time>
              {item.state === 'Completed' ? (
                item.sectionId ? (
                  <Link
                    className="lms-mobile-text-link"
                    href={lmsHref(
                      `/learn/courses/${item.courseId}/sessions/${item.sectionId}`,
                    )}
                  >
                    View session &amp; recording{' '}
                    <span aria-hidden="true">→</span>
                  </Link>
                ) : (
                  <Link
                    className="lms-mobile-text-link"
                    href={lmsHref('/learn/lectures')}
                  >
                    View published recordings <span aria-hidden="true">→</span>
                  </Link>
                )
              ) : (
                <LiveClassList classes={[item]} featured />
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="lms-mobile-empty">
          {tab === 'upcoming'
            ? 'No upcoming classes are scheduled.'
            : 'No completed classes yet.'}
        </p>
      )}
    </section>
  );
}
