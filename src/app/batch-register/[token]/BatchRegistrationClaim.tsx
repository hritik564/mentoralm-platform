'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';

type RegistrationPreview = {
  batchName: string;
  courseTitle: string;
  eligibilityMode: 'ENROLLMENT_CODE' | 'ROSTER_MATCH';
  codeRequired: boolean;
  expiresAt: string;
  available: boolean;
  registrationOpen: boolean;
};

export function BatchRegistrationClaim({ token }: { token: string }) {
  const router = useRouter(),
    { isLoaded, isSignedIn } = useUser(),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [preview, setPreview] = useState<RegistrationPreview | null>(null),
    [previewError, setPreviewError] = useState(''),
    [previewLoading, setPreviewLoading] = useState(true);
  const returnTo = `/batch-register/${encodeURIComponent(token)}`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/batch-registration/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json()) as RegistrationPreview & {
          error?: string;
        };
        if (!response.ok)
          throw new Error(body.error || 'This invitation is unavailable.');
        setPreview(body);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setPreviewError(
            error instanceof Error
              ? error.message
              : 'This invitation is unavailable.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setPreviewLoading(false);
      });
    return () => controller.abort();
  }, [token]);
  if (!isLoaded) return <p>Checking your MentoraLM session…</p>;
  if (previewLoading)
    return (
      <section className="batch-registration-card" aria-live="polite">
        <p>Checking your invitation…</p>
      </section>
    );
  if (!preview)
    return (
      <section className="batch-registration-card">
        <h1>Invitation unavailable</h1>
        <p role="alert">
          {previewError || 'This invitation is invalid, expired, or revoked.'}
        </p>
      </section>
    );
  if (!isSignedIn)
    return (
      <section className="batch-registration-card">
        <p className="lms-eyebrow">MentoraLM Student Registration</p>
        <h1>Join {preview.batchName}</h1>
        <p>
          Course: <strong>{preview.courseTitle}</strong>
        </p>
        <p>
          Use your own MentoraLM account. Email verification and the Batch
          roster match are required before access is granted. Verified email
          confirms account control only; it is not guardian consent.
        </p>
        {!preview.available && (
          <p role="status">
            This Batch is not currently accepting new enrollment.
          </p>
        )}
        {!preview.registrationOpen && (
          <p role="status">
            Self-registration is temporarily unavailable. Contact your program
            administrator for help.
          </p>
        )}
        <div className="batch-registration-actions">
          {preview.available && preview.registrationOpen ? (
            <>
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
            </>
          ) : (
            <span className="lms-muted" aria-disabled="true">
              Sign in and sign-up are unavailable for this invitation.
            </span>
          )}
        </div>
      </section>
    );
  return (
    <section className="batch-registration-card">
      <p className="lms-eyebrow">MentoraLM Student Access</p>
      <h1>Join {preview.batchName}</h1>
      <p>
        Course: <strong>{preview.courseTitle}</strong>
      </p>
      <p>
        Registration requires your signed-in account and a verified primary
        email matched to the school-authorized Batch roster. Email verification
        is not guardian consent. This invitation is private; do not forward it.
      </p>
      {!preview.available || !preview.registrationOpen ? (
        <p role="status">
          This Batch registration is currently unavailable. Contact your program
          administrator for help.
        </p>
      ) : (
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
          {preview.codeRequired && (
            <label>
              Enrollment code
              <input
                autoComplete="off"
                maxLength={120}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
          )}
          <button className="lms-action" disabled={busy}>
            {busy ? 'Verifying…' : 'Verify and join Batch'}
          </button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
      <p className="lms-muted">
        A forwarded link cannot replace the verified email match to the exact
        school-authorized Batch roster. Email verification is not guardian
        consent, and this link never allows choosing a different Course or
        Batch.
      </p>
    </section>
  );
}
