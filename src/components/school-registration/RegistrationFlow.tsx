'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { SchoolRegistration } from '@/lib/school-registration/student';
import { Brand } from '../layout/Brand';
type View = Awaited<ReturnType<SchoolRegistration['read']>>;
export function RegistrationFlow({ initial }: { initial: View }) {
  const [v, setView] = useState(initial),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  async function claim() {
    setBusy(true);
    setNotice('');
    try {
      const r = await fetch('/api/school-registration/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        cache: 'no-store',
      });
      if (!r.ok)
        throw Error(
          'This registration could not be linked to your account. Refresh or contact Support.',
        );
      setView(await r.json());
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const r = await fetch('/api/school-registration/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acknowledged: true,
          noticeVersion: v.noticeVersion,
        }),
        cache: 'no-store',
      });
      if (!r.ok)
        throw Error(
          'Registration could not be submitted. Refresh or contact Support; no access has been granted.',
        );
      setView(await r.json());
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="school-entry">
      <Brand href="/" />
      <section className="school-entry-card">
        <p className="academic-eyebrow">School registration</p>
        <h1>{v.course}</h1>
        <p>
          {v.program} · {v.school}
        </p>
        <h2>{v.batch}</h2>
        <p>
          Application reference: <strong>{v.reference}</strong>
        </p>
        <p className="school-entry-status" role="status">
          {v.state.replaceAll('_', ' ')}
          {v.state === 'APPROVED' ? ` · ${v.access}` : ''}
        </p>
        {!v.signedIn ? (
          <>
            <p>
              Use your existing MentoraLM account to continue. New account
              creation through this school flow remains unavailable until staff
              record a pre-account consent attestation. That attestation is not
              independent proof. An invitation is not parental consent.
            </p>
            <Link className="admin-button" href="/school-registration/sign-in">
              Sign in
            </Link>
            {v.canSignup ? (
              <Link
                className="admin-button secondary"
                href="/school-registration/sign-up"
              >
                Create account after staff review
              </Link>
            ) : (
              <p>
                New student? Ask MentoraLM Support to review the adult/guardian
                consent process using your application reference before signup.
                Do not send identity documents through this form.
              </p>
            )}
          </>
        ) : (
          <>
            {v.canClaim && (
              <div>
                <p>
                  Continue only if you want to associate this invitation with
                  your signed-in MentoraLM account. This does not grant access.
                </p>
                <button
                  className="admin-button"
                  type="button"
                  disabled={busy}
                  onClick={claim}
                >
                  Continue with this account
                </button>
              </div>
            )}
            {v.canSubmit ? (
              <form onSubmit={submit}>
                <p>
                  Your existing account identity and profile are retained. No
                  additional phone number, address or date of birth is required.
                </p>
                <p>{v.notice}</p>
                <p>
                  <Link href="/privacy">Privacy Policy</Link> ·{' '}
                  <Link href="/terms">Terms</Link>
                </p>
                <label>
                  <input type="checkbox" required disabled={busy} /> I have read
                  the registration notice and request manual review.
                </label>
                <button className="admin-button" disabled={busy}>
                  {v.renewal ? 'Resubmit for review' : 'Submit for review'}
                </button>
              </form>
            ) : v.state === 'PENDING_APPROVAL' ? (
              <p>
                Your application is pending authorized review.{' '}
                {v.consent === 'ATTESTED'
                  ? 'A staff consent attestation is recorded; the underlying evidence is not independently proven by this system.'
                  : 'Required consent/identity verification remains pending.'}{' '}
                This application does not grant Course Enrollment or LMS access.
              </p>
            ) : v.state === 'REJECTED' ? (
              <p>
                This application was not approved. Contact Support if you
                believe a correction is needed. Existing independent learning
                access is unchanged.
              </p>
            ) : v.state === 'APPROVED' ? (
              <>
                <p>
                  {v.access === 'ACTIVE'
                    ? 'Your current Course and LMS access checks pass.'
                    : v.access === 'ENROLLED'
                      ? 'Your Course Enrollment is recorded. LMS access still depends on current entitlement and Batch settings.'
                      : 'The approval decision is retained, but current learning access is unavailable. Contact Support.'}
                </p>
                <Link className="admin-button" href="/learn">
                  Open LMS
                </Link>
              </>
            ) : null}
            {v.state !== 'APPROVED' && v.access !== 'UNAVAILABLE' && (
              <p>
                Existing Course access: {v.access}. This application has not
                granted it. <Link href="/learn">Open existing LMS access</Link>
              </p>
            )}
            <button
              className="admin-button secondary"
              disabled={busy}
              onClick={() => location.reload()}
            >
              Refresh status
            </button>
          </>
        )}
        <p role="alert">{notice}</p>
        <p>
          No payment is requested here. School sponsorship, Course Enrollment
          and LMS authorization are reviewed separately.
        </p>
        <a href="mailto:care@mentoralm.com">Contact MentoraLM Support</a>
      </section>
    </main>
  );
}
export function RegistrationUnavailable() {
  return (
    <main className="school-entry">
      <Brand href="/" />
      <section className="school-entry-card">
        <h1>Registration unavailable</h1>
        <p>
          This invitation is unavailable or this account cannot use it. Ask your
          school or MentoraLM Support for help. No learning access has been
          granted.
        </p>
        <a href="mailto:care@mentoralm.com">Contact Support</a>
      </section>
    </main>
  );
}
