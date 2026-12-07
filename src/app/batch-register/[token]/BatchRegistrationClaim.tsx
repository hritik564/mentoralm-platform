'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';

export function BatchRegistrationClaim({ token }: { token: string }) {
  const router = useRouter(),
    { isLoaded, isSignedIn } = useUser(),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const returnTo = `/batch-register/${encodeURIComponent(token)}`;
  if (!isLoaded) return <p>Checking your MentoraLM session…</p>;
  if (!isSignedIn)
    return (
      <section className="batch-registration-card">
        <h1>Join your MentoraLM Batch</h1>
        <p>Sign in with your own MentoraLM account to continue.</p>
        <div className="batch-registration-actions">
          <Link
            className="lms-action"
            href={`/lms-auth/sign-in?redirect_url=${encodeURIComponent(returnTo)}`}
          >
            Sign in
          </Link>
          <Link
            className="lms-action lms-action--secondary"
            href={`/lms-auth/sign-up?redirect_url=${encodeURIComponent(returnTo)}`}
          >
            Create account
          </Link>
        </div>
      </section>
    );
  return (
    <section className="batch-registration-card">
      <p className="lms-eyebrow">MentoraLM Student Access</p>
      <h1>Join your MentoraLM Batch</h1>
      <p>
        Registration requires your signed-in account and a verified primary
        email. An enrollment code is required only when your invitation asks for
        one. This invitation is private; do not forward it.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage('');
          try {
            const response = await fetch(
              `/api/batch-registration/${encodeURIComponent(token)}/claim`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(code ? { code } : {}),
                cache: 'no-store',
              },
            );
            const body = (await response.json()) as { error?: string };
            if (!response.ok)
              throw new Error(
                body.error || 'Registration could not be completed.',
              );
            router.push('/learn');
          } catch (cause) {
            setMessage(
              cause instanceof Error
                ? cause.message
                : 'Registration could not be completed.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Enrollment code (if supplied)
          <input
            autoComplete="off"
            maxLength={120}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        <button className="lms-action" disabled={busy}>
          {busy ? 'Verifying…' : 'Verify and join Batch'}
        </button>
      </form>
      {message && <p role="alert">{message}</p>}
      <p className="lms-muted">
        A forwarded link or shared code cannot create a Clerk identity or grant
        access without your verified account and the matching Batch eligibility
        check.
      </p>
    </section>
  );
}
