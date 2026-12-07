'use client';
import { useState } from 'react';
import { adminRequest, useAdminData } from './client';
import { Field } from './academic/forms';
import { Pill, State } from './Primitives';
import type { StudentList } from './types';

type Summary = {
  seatLimit: number | null;
  membershipCount: number;
  lmsAccessEnabled: boolean;
  coursePublished: boolean;
  admissionReady: boolean;
  pendingRoster: number;
  rosterEnrolled: number;
  link: {
    mode: 'ENROLLMENT_CODE' | 'ROSTER_MATCH';
    expiresAt: string;
    revoked: boolean;
    usedCount: number;
  } | null;
};
type PreviewRow = {
  line: number;
  email: string;
  issue: string | null;
  disposition: 'INVALID' | 'PENDING_CLAIM' | 'EXISTING_VERIFIED_STUDENT';
  userId: string | null;
};

export function BatchEnrollmentPanel({
  batchRef,
  onSaved,
}: {
  batchRef: string;
  onSaved: () => void;
}) {
  const [q, setQ] = useState(''),
    [csv, setCsv] = useState(''),
    [preview, setPreview] = useState<PreviewRow[] | null>(null),
    [mode, setMode] = useState<'ENROLLMENT_CODE' | 'ROSTER_MATCH'>(
      'ENROLLMENT_CODE',
    ),
    [expiresAt, setExpiresAt] = useState(''),
    [oneTimeLink, setOneTimeLink] = useState<{
      path: string;
      code: string | null;
      expiresAt: string;
    } | null>(null),
    [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    summary = useAdminData<Summary>(`academic/batches/${batchRef}/enrollment`),
    students = useAdminData<StudentList>(
      q.trim() ? `students?q=${encodeURIComponent(q.trim())}` : null,
    );

  async function run<T>(path: string, body: unknown) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await adminRequest<T>(path, body);
      setNotice('Saved.');
      summary.reload();
      onSaved();
      return result;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to complete request.',
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  const ready = summary.data?.admissionReady;
  return (
    <section className="admin-card batch-enrollment-panel">
      <header className="admin-card-heading">
        <div>
          <h2>Enrollment methods</h2>
          <p className="admin-muted">
            Add an existing student, import a roster, or issue a Batch-specific
            registration link. No Clerk identity is created by roster import.
          </p>
        </div>
        <Pill>{ready ? 'LMS gates ready' : 'LMS access gated'}</Pill>
      </header>
      <p className="admin-callout">
        Course publication, an active Batch and enabled Batch LMS access are
        required for immediate student access. Marketplace purchase gates are
        preserved. Registration requires a verified Clerk identity. Hosted
        registration remains closed pending release and consent-policy review.
      </p>
      <div className="batch-enrollment-columns">
        <section>
          <h3>Add existing student</h3>
          <label>
            Search by name, email or Student ID
            <input
              value={q}
              maxLength={100}
              onChange={(event) => {
                setQ(event.target.value);
                setSelected('');
              }}
            />
          </label>
          <State
            loading={students.loading}
            error={students.error}
            reload={students.reload}
          />
          <Field label="Existing registered student">
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Choose a verified student</option>
              {students.data?.rows.map((student) => (
                <option value={student.ref} key={student.ref}>
                  {student.identity.name} · {student.studentId || 'No ID'}
                </option>
              ))}
            </select>
          </Field>
          <button
            className="admin-button"
            type="button"
            disabled={!selected || busy || !ready}
            onClick={async () => {
              const result = await run<{ enrolled: number }>(
                `academic/batches/${batchRef}/enrollment/existing`,
                { studentRefs: [selected] },
              );
              if (result) setSelected('');
            }}
          >
            Add to Batch and Course
          </button>
          <p className="admin-muted">
            The server rechecks Student status, explicit denial, payment
            provenance, capacity and duplicate membership.
          </p>
        </section>
        <section>
          <h3>Bulk CSV import</h3>
          <a href="/templates/batch-roster-template.csv" download>
            Download CSV template
          </a>
          <label>
            Roster CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (event) => {
                setPreview(null);
                setCsv('');
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                if (file.size > 60_000) {
                  setError('CSV files must be 60 KB or smaller.');
                  return;
                }
                setCsv(await file.text());
              }}
            />
          </label>
          <button
            className="admin-button secondary"
            type="button"
            disabled={!csv || busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                setPreview(
                  await adminRequest<PreviewRow[]>(
                    `academic/batches/${batchRef}/enrollment/csv-preview`,
                    { csv },
                  ),
                );
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : 'CSV preview failed.',
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Validate and preview
          </button>
          {preview && (
            <>
              <p>
                {
                  preview.filter(
                    (row) => row.disposition === 'EXISTING_VERIFIED_STUDENT',
                  ).length
                }{' '}
                existing verified accounts ·{' '}
                {
                  preview.filter((row) => row.disposition === 'PENDING_CLAIM')
                    .length
                }{' '}
                pending identity claims ·{' '}
                {preview.filter((row) => row.disposition === 'INVALID').length}{' '}
                invalid rows
              </p>
              <ul className="batch-roster-preview">
                {preview.map((row) => (
                  <li key={`${row.line}:${row.email}`}>
                    Row {row.line} · {row.email} ·{' '}
                    {row.issue || row.disposition}
                  </li>
                ))}
              </ul>
              <button
                className="admin-button"
                type="button"
                disabled={
                  busy ||
                  !ready ||
                  preview.some((row) => row.disposition === 'INVALID')
                }
                onClick={async () => {
                  const result = await run<{
                    enrolled: number;
                    pending: number;
                    reused: number;
                  }>(`academic/batches/${batchRef}/enrollment/csv-confirm`, {
                    csv,
                  });
                  if (result) {
                    setNotice(
                      `Import confirmed: ${result.enrolled} enrolled, ${result.pending} pending claim, ${result.reused} reused.`,
                    );
                    setCsv('');
                    setPreview(null);
                  }
                }}
              >
                Confirm import
              </button>
            </>
          )}
          <p className="admin-muted">
            Only verified existing Clerk users are enrolled. Other rows are
            stored as keyed email digests and remain pending until their owner
            signs in with a verified matching email.
          </p>
        </section>
        <section>
          <h3>Batch registration link</h3>
          <p>
            {summary.data?.membershipCount ?? '—'} memberships
            {summary.data?.seatLimit
              ? ` / ${summary.data.seatLimit} seats`
              : ''}{' '}
            · Pending roster: {summary.data?.pendingRoster ?? '—'} · roster
            claims completed: {summary.data?.rosterEnrolled ?? '—'}
          </p>
          {summary.data?.link && !summary.data.link.revoked && (
            <p>
              Active {summary.data.link.mode.replaceAll('_', ' ')} link ·{' '}
              expires {new Date(summary.data.link.expiresAt).toLocaleString()} ·{' '}
              claims {summary.data.link.usedCount}
            </p>
          )}
          <label>
            Eligibility
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as typeof mode)}
            >
              <option value="ENROLLMENT_CODE">
                Verified account + enrollment code
              </option>
              <option value="ROSTER_MATCH">
                Verified account + preapproved roster
              </option>
            </select>
          </label>
          <Field label="Expires (local time, within 90 days)">
            <input
              type="datetime-local"
              required
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </Field>
          <div className="admin-actions">
            <button
              className="admin-button"
              type="button"
              disabled={!ready || busy || !expiresAt}
              onClick={async () => {
                const result = await run<{
                  path: string;
                  code: string | null;
                  expiresAt: string;
                }>(`academic/batches/${batchRef}/enrollment/link`, {
                  mode,
                  expiresAt: new Date(expiresAt).toISOString(),
                });
                if (result) setOneTimeLink(result);
              }}
            >
              Create or rotate link
            </button>
            {summary.data?.link && !summary.data.link.revoked && (
              <button
                className="admin-danger-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm('Revoke the active Batch registration link?')) {
                    setOneTimeLink(null);
                    void run(
                      `academic/batches/${batchRef}/enrollment/revoke-link`,
                      {},
                    );
                  }
                }}
              >
                Revoke link
              </button>
            )}
          </div>
          {oneTimeLink && (
            <div className="batch-registration-one-time" role="status">
              <strong>Copy this one-time secret now</strong>
              <code>{oneTimeLink.path}</code>
              {oneTimeLink.code && (
                <code>Eligibility code: {oneTimeLink.code}</code>
              )}
              <p>
                Rotating or revoking the link invalidates the previous link.
              </p>
            </div>
          )}
          <p className="admin-muted">
            Link/code alone cannot identify a student. Claim requires an
            authenticated Clerk session with a verified primary email. Hosted
            registration is fail-closed until separately approved.
          </p>
        </section>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <State
        loading={summary.loading}
        error={summary.error}
        reload={summary.reload}
      />
    </section>
  );
}
