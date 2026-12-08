'use client';
import { useState } from 'react';
import type { RegistrationAdmin } from '@/lib/school-registration/admin';
import { useAdminData, useAdminMutation } from '../client';
import { State, Pager, AdminDialog } from '../Primitives';
import { Field, FormActions } from '../academic/forms';
type View = Awaited<ReturnType<RegistrationAdmin['view']>>;
type Applications = Awaited<ReturnType<RegistrationAdmin['applications']>>;
export function SponsorshipForm({
  path,
  onClose,
  onSaved,
}: {
  path: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const m = useAdminMutation(onSaved);
  return (
    <AdminDialog
      title="Record school sponsorship attestation"
      onClose={onClose}
    >
      <form
        className="admin-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void m.save(`${path}/sponsors`, {
            reference: f.get('reference'),
            maximum: Number(f.get('maximum')),
            expiresAt: new Date(String(f.get('expires'))).toISOString(),
            verified: true,
          });
        }}
      >
        <Field label="External authorization reference">
          <input
            name="reference"
            required
            minLength={3}
            maxLength={120}
            pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,119}"
          />
        </Field>
        <Field label="Approved seat limit">
          <input name="maximum" required type="number" min={1} max={10000} />
        </Field>
        <Field label="Authorization expiry (your local time)">
          <input name="expires" type="datetime-local" required />
        </Field>
        <label>
          <input type="checkbox" required /> I attest that I reviewed the
          sponsorship authorization, scope and seat limit outside this form.
        </label>
        <p>
          Opaque reference only: do not enter document contents, URLs, identity
          numbers or personal details. No payment or funding record is created.
        </p>
        <FormActions busy={m.busy} notice={m.notice} />
      </form>
    </AdminDialog>
  );
}
export function Applications({
  path,
  sponsors,
  onChanged,
  refreshKey,
  registrationEnabled,
}: {
  path: string;
  sponsors: View['sponsors']['rows'];
  onChanged: () => void;
  refreshKey: string;
  registrationEnabled: boolean;
}) {
  const [page, setPage] = useState(1),
    [state, setState] = useState('PENDING_APPROVAL'),
    d = useAdminData<Applications>(
      `${path}/applications?${new URLSearchParams({ page: String(page), state })}`,
      refreshKey,
    ),
    m = useAdminMutation(() => {
      d.reload();
      onChanged();
    }),
    [selected, setSelected] = useState<Applications['rows'][number] | null>(
      null,
    ),
    [action, setAction] = useState<'VERIFY_CONSENT' | 'APPROVE'>(
      'VERIFY_CONSENT',
    );
  return (
    <section>
      <h4>View Registrations / Review Pending Applications</h4>
      <Field label="Application state">
        <select
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(1);
          }}
        >
          <option value="">
            All applications, including pre-account consent requests
          </option>
          {['INVITED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <State {...d} />
      <p role="status">{m.notice}</p>
      <ul className="learning-context-list">
        {d.data?.rows.map((a) => (
          <li className="learning-context-row" key={a.ref}>
            <div>
              <strong>{a.reference}</strong>
              <p>
                {a.studentId || 'Account not submitted'} · {a.state} ·
                Invitation: {a.invitationState} · Consent: {a.consent}
              </p>
              <p>
                {a.enrollment
                  ? `Enrollment: ${a.enrollment}`
                  : 'No Enrollment granted by this application'}
              </p>
            </div>
            {!['APPROVED', 'REJECTED'].includes(a.state) && (
              <div className="academic-actions">
                <button
                  className="admin-button secondary"
                  disabled={!registrationEnabled || !a.canReview}
                  onClick={() => {
                    setSelected(a);
                    setAction('VERIFY_CONSENT');
                  }}
                >
                  Record consent attestation
                </button>
                {a.state === 'PENDING_APPROVAL' && (
                  <>
                    <button
                      className="admin-button"
                      disabled={
                        !registrationEnabled ||
                        a.consent !== 'ATTESTED' ||
                        !sponsors.length ||
                        !a.canReview
                      }
                      onClick={() => {
                        setSelected(a);
                        setAction('APPROVE');
                      }}
                    >
                      Approve Enrollment
                    </button>
                    <button
                      className="admin-text-link"
                      disabled={m.busy}
                      onClick={() =>
                        m.save(`${path}/applications/${a.ref}`, {
                          action: 'REJECT',
                          revision: a.revision,
                        })
                      }
                    >
                      Reject Application
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {d.data && (
        <Pager page={d.data.page} total={d.data.total} onPage={setPage} />
      )}
      <p>
        Approval requires persisted staff attestations for consent bound to the
        authenticated applicant and a current Batch sponsorship. These records
        are not independently proven evidence. Explicit disabled access blocks
        approval. Existing memberships are never silently reactivated.
      </p>
      {selected && (
        <AdminDialog
          title={
            action === 'VERIFY_CONSENT'
              ? 'Record consent verification attestation'
              : 'Approve school Enrollment'
          }
          onClose={() => setSelected(null)}
        >
          <form
            className="admin-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const r = await m.save(
                `${path}/applications/${selected.ref}`,
                action === 'VERIFY_CONSENT'
                  ? {
                      action,
                      revision: selected.revision,
                      reference: f.get('reference'),
                      kind: f.get('kind'),
                      verified: true,
                    }
                  : {
                      action,
                      revision: selected.revision,
                      sponsorshipRef: f.get('sponsor'),
                    },
              );
              if (r) setSelected(null);
            }}
          >
            <p>
              Application {selected.reference} ·{' '}
              {selected.registered
                ? 'Record an attestation bound to this authenticated Student ID.'
                : 'Pre-account check: repeat the attestation after the account application is submitted to bind its identity.'}
            </p>
            {action === 'VERIFY_CONSENT' ? (
              <>
                <Field label="Consent verification reference">
                  <input
                    name="reference"
                    required
                    minLength={3}
                    maxLength={120}
                    pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,119}"
                  />
                </Field>
                <Field label="Attested basis">
                  <select name="kind">
                    <option value="GUARDIAN">
                      Staff-attested parent / lawful guardian consent
                    </option>
                    <option value="ADULT">
                      Staff-attested adult consent and age
                    </option>
                  </select>
                </Field>
                <label>
                  <input type="checkbox" required /> I attest that I reviewed
                  the required evidence and its binding to this applicant
                  outside this form.
                </label>
              </>
            ) : (
              <>
                <Field label="Staff-attested sponsorship">
                  <select required name="sponsor">
                    <option value="">Choose a current authorization</option>
                    {sponsors.map((s) => (
                      <option key={s.ref} value={s.ref}>
                        {s.reference || 'Authorization'} · {s.maximum} seats ·{' '}
                        {new Date(s.expiresAt).toLocaleDateString()}
                      </option>
                    ))}
                  </select>
                </Field>
                <label>
                  <input type="checkbox" required /> I authorize this academic
                  Enrollment and exact Batch membership. No commercial grant or
                  LMS override will be created.
                </label>
              </>
            )}
            <FormActions busy={m.busy} notice={m.notice} />
          </form>
        </AdminDialog>
      )}
    </section>
  );
}
