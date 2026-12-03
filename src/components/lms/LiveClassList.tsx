'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
export function LiveClassList({ classes }: { classes: Classes }) {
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
  return (
    <section className="lms-section" aria-label="Live class schedule">
      <h2>Live classes</h2>
      <button
        className="lms-action lms-action--secondary"
        onClick={() => router.refresh()}
      >
        Refresh schedule
      </button>
      <p>
        Times use each class’s scheduled timezone. Class access is checked again
        when you join.
      </p>
      <p role="status">{message}</p>
      {!classes.length ? (
        <p>No published live classes for your eligible Batches.</p>
      ) : (
        <ul className="lms-dense-list">
          {classes.map((c) => (
            <li key={c.id} className="lms-learning-row">
              <div className="lms-row-main">
                <h3>{c.title}</h3>
                <p>
                  {c.course} · {c.instructor}
                </p>
                <p>
                  {new Date(c.startsAt).toLocaleString('en-GB', {
                    timeZone: c.timezone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}{' '}
                  ({c.timezone}) · {c.state}
                </p>
              </div>
              <button
                className="lms-action"
                disabled={busy || !c.canJoin}
                onClick={() => join(c.id)}
              >
                {c.canJoin
                  ? 'Join Live Class'
                  : c.state === 'Completed'
                    ? 'Class ended'
                    : 'Join window not open'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
