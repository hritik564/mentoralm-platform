'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
import { ProductButton } from '@/components/ui/ProductButton';
export function LiveClassList({
  classes,
  featured = false,
}: {
  classes: Classes;
  featured?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function join(id: string) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(`/api/lms/live-classes/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Class access is unavailable.');
      window.location.assign(data.url);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Class access is unavailable.',
      );
    } finally {
      setBusy(false);
    }
  }
  const upcoming = classes.filter((item) => item.state !== 'Completed');
  const today = upcoming.filter((item) => item.today);
  const later = upcoming.filter((item) => !item.today);
  const previous = classes.filter((item) => item.state === 'Completed');
  function rows(items: Classes) {
    return (
      <ul className="lms-dense-list">
        {items.map((c) => (
          <li key={c.id} className="lms-learning-row">
            <div className="lms-row-main">
              <span className="lms-eyebrow">
                {c.course} · {c.batch} ({c.batchCode})
              </span>
              <h3>{c.title}</h3>
              {c.curriculumSession && (
                <p>Curriculum session: {c.curriculumSession}</p>
              )}
              <p>Instructor: {c.instructor}</p>
              <p>
                <time dateTime={c.startsAt}>
                  {new Date(c.startsAt).toLocaleString('en-GB', {
                    timeZone: c.timezone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>{' '}
                –{' '}
                <time dateTime={c.endsAt}>
                  {new Date(c.endsAt).toLocaleTimeString('en-GB', {
                    timeZone: c.timezone,
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>{' '}
                ({c.timezone})
              </p>
            </div>
            <span className="lms-status">{c.state}</span>
            <ProductButton
              size="small"
              disabled={busy || !c.canJoin}
              loading={busy}
              onClick={() => join(c.id)}
            >
              {c.canJoin
                ? 'Join Live Class'
                : c.state === 'Completed'
                  ? 'Class ended'
                  : 'Join window not open'}
            </ProductButton>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section
      className={`lms-section${featured ? ' lms-live-featured' : ''}`}
      aria-label={featured ? 'Next eligible live class' : 'Live class schedule'}
      id={featured ? undefined : 'live-classes'}
    >
      {!featured && <h2>Live class schedule</h2>}
      {!featured && (
        <>
          <ProductButton
            variant="secondary"
            size="small"
            onClick={() => router.refresh()}
          >
            Refresh schedule
          </ProductButton>
          <p>
            Times use each class’s scheduled timezone. Class access is checked
            again when you join.
          </p>
        </>
      )}
      <p role="status" aria-live="polite">
        {message}
      </p>
      {!classes.length ? (
        <p>No published live classes for your eligible Batches.</p>
      ) : featured ? (
        rows(classes)
      ) : (
        <>
          <section
            className="lms-schedule-group"
            aria-labelledby="lms-upcoming"
          >
            <h3 id="lms-upcoming">Today’s classes</h3>
            {today.length ? (
              rows(today)
            ) : (
              <p>No class is scheduled for today in your eligible Batches.</p>
            )}
          </section>
          <section className="lms-schedule-group" aria-labelledby="lms-later">
            <h3 id="lms-later">Upcoming classes</h3>
            {later.length ? (
              rows(later)
            ) : (
              <p>
                No upcoming classes are scheduled for your eligible Batches.
              </p>
            )}
          </section>
          {previous.length > 0 && (
            <section
              className="lms-schedule-group"
              aria-labelledby="lms-previous"
            >
              <h3 id="lms-previous">Previous sessions</h3>
              {rows(previous)}
            </section>
          )}
        </>
      )}
    </section>
  );
}
