'use client';
import { useState } from 'react';
import { Applications, SponsorshipForm } from './SchoolRegistrationReview';
import type { RegistrationAdmin } from '@/lib/school-registration/admin';
import { useAdminData, useAdminMutation, adminRequest } from '../client';
import { State, Pager, AdminDialog, Pill } from '../Primitives';
import { Field, FormActions } from '../academic/forms';
type View = Awaited<ReturnType<RegistrationAdmin['view']>> & {
  registrationEnabled: boolean;
};
export function SchoolRegistrationWorkspace({
  courseRef,
  batchRef,
  onChanged,
}: {
  courseRef: string;
  batchRef: string;
  onChanged?: () => void;
}) {
  const path = `school-registration/${courseRef}/${batchRef}`,
    [page, setPage] = useState(1),
    data = useAdminData<View>(`${path}?page=${page}`),
    mutation = useAdminMutation(() => {
      data.reload();
      onChanged?.();
    }),
    [issuing, setIssuing] = useState(false),
    [sponsoring, setSponsoring] = useState(false),
    [url, setUrl] = useState(''),
    [notice, setNotice] = useState(''),
    [issueBusy, setIssueBusy] = useState(false);
  return (
    <section className="admin-card school-registration-workspace">
      <h3>Student Registration</h3>
      <p>
        Manual review only. Invitation possession is not sponsorship approval, a
        consent attestation or learning access.
      </p>
      <State {...data} />
      {data.data &&
        (() => {
          const v = data.data;
          return (
            <>
              {!!v.readiness.length && (
                <ul className="admin-callout">
                  {v.readiness.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
              {!v.registrationEnabled && (
                <p role="status">
                  Real student onboarding is disabled for this Production
                  release. Invitation, sponsorship and consent attestations are
                  unavailable until their release conditions pass.
                </p>
              )}
              <p>
                {v.pending} pending approvals · {v.enrolled} approved
                applications with Enrollment
              </p>
              <div className="academic-actions">
                <button
                  className="admin-button"
                  disabled={!v.registrationEnabled || !!v.readiness.length}
                  onClick={() => {
                    setUrl('');
                    setIssuing(true);
                  }}
                >
                  Create Invitation
                </button>
                <button
                  className="admin-button secondary"
                  disabled={mutation.busy}
                  onClick={() => {
                    if (
                      confirm(
                        'Close all current invitations for this exact Batch? Future submissions and approvals will stop.',
                      )
                    )
                      void mutation.save(`${path}/close`, {});
                  }}
                >
                  Close Registration
                </button>
                {v.personal && (
                  <button
                    className="admin-button secondary"
                    disabled={!v.registrationEnabled}
                    onClick={() => setSponsoring(true)}
                  >
                    Record sponsorship attestation
                  </button>
                )}
              </div>
              <p role="status">{mutation.notice || notice}</p>
              {url && (
                <section className="admin-callout">
                  <h4>Copy this link now</h4>
                  <p>
                    The bearer link is displayed only in this issuance response.
                    It cannot be retrieved later. Revoke and reissue if needed.
                  </p>
                  <input
                    aria-label="New registration link"
                    value={url}
                    readOnly
                  />
                  <button
                    className="admin-button secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(url);
                        setNotice(
                          'Registration link copied. Share privately with the intended school.',
                        );
                      } catch {
                        setNotice(
                          'Clipboard unavailable. Select and copy the link above.',
                        );
                      }
                    }}
                  >
                    Copy Registration Link
                  </button>
                  <button
                    className="admin-text-link"
                    onClick={() => setUrl('')}
                  >
                    Hide link
                  </button>
                </section>
              )}
              <h4>Invitations</h4>
              <ul className="learning-context-list">
                {v.invitations.map((i) => (
                  <li className="learning-context-row" key={i.ref}>
                    <div>
                      <Pill>{i.status}</Pill>
                      <p>
                        Expires {new Date(i.expiresAt).toLocaleString('en-GB')}
                      </p>
                      <p>
                        {i.accepted}/{i.maximum} registrations accepted ·{' '}
                        {i.policy}
                      </p>
                    </div>
                    {i.status !== 'REVOKED' && (
                      <button
                        className="admin-text-link"
                        disabled={mutation.busy}
                        onClick={() =>
                          mutation.save(`${path}/invitations/${i.ref}`, {})
                        }
                      >
                        Revoke Invitation
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!v.total && (
                <p>
                  No invitations. Create a bounded, expiring link for this
                  Batch.
                </p>
              )}
              <Pager page={v.page} total={v.total} onPage={setPage} />
              <h4>Staff-attested sponsorship authorizations</h4>
              <p>
                These references record staff attestations. MentoraLM has not
                independently proven the underlying evidence, school identity,
                funding or parental consent.
              </p>
              <ul>
                {v.sponsors.rows.map((s) => (
                  <li key={s.ref}>
                    <Pill>{s.status}</Pill> {s.reference || 'Authorization'} ·{' '}
                    {s.maximum} maximum approvals · expires{' '}
                    {new Date(s.expiresAt).toLocaleString('en-GB')}
                    {v.personal && s.status === 'ACTIVE' && (
                      <button
                        className="admin-text-link"
                        disabled={mutation.busy}
                        onClick={() =>
                          mutation.save(`${path}/sponsors/${s.ref}`, {
                            revision: s.revision,
                          })
                        }
                      >
                        Revoke sponsorship for future approvals
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <Pager page={v.page} total={v.sponsors.total} onPage={setPage} />
              {v.personal ? (
                <Applications
                  refreshKey={
                    JSON.stringify(v.invitations) + JSON.stringify(v.sponsors)
                  }
                  onChanged={() => {
                    data.reload();
                    onChanged?.();
                  }}
                  path={path}
                  registrationEnabled={v.registrationEnabled}
                  sponsors={v.sponsors.rows.filter(
                    (s) => s.status === 'ACTIVE',
                  )}
                />
              ) : (
                <p>
                  Personal applications and consent review require Students
                  permission.
                </p>
              )}
              {issuing && (
                <AdminDialog
                  title="Create Batch registration invitation"
                  onClose={() => setIssuing(false)}
                >
                  <form
                    className="admin-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      setIssueBusy(true);
                      try {
                        const r = await adminRequest<{ url: string }>(
                          `${path}/invitations`,
                          {
                            expiresAt: new Date(
                              String(f.get('expires')),
                            ).toISOString(),
                            maximum: Number(f.get('maximum')),
                            sponsorshipRef: f.get('sponsor') || null,
                          },
                        );
                        setUrl(r.url);
                        setIssuing(false);
                        data.reload();
                      } catch {
                        setNotice(
                          'Invitation not issued. Check eligibility, expiry and limits.',
                        );
                      } finally {
                        setIssueBusy(false);
                      }
                    }}
                  >
                    <Field label="Invitation expiry (your local time)">
                      <input type="datetime-local" name="expires" required />
                    </Field>
                    <Field label="Maximum registrations">
                      <input
                        name="maximum"
                        type="number"
                        min={1}
                        max={2000}
                        required
                        defaultValue={30}
                      />
                    </Field>
                    <Field label="Sponsorship reference (optional)">
                      <select name="sponsor">
                        <option value="">
                          No staff attestation yet — pending review only
                        </option>
                        {v.personal &&
                          v.sponsors.rows
                            .filter((s) => s.status === 'ACTIVE')
                            .map((s) => (
                              <option key={s.ref} value={s.ref}>
                                {s.reference || 'Authorization'} · {s.maximum}{' '}
                                seats ·{' '}
                                {new Date(s.expiresAt).toLocaleDateString()}
                              </option>
                            ))}
                      </select>
                    </Field>
                    <p>
                      Expiry must be within 30 days. The Course must be
                      published and the Batch active or planned with school
                      metadata. This link never auto-enrolls students.
                    </p>
                    <FormActions busy={issueBusy} notice={notice} />
                  </form>
                </AdminDialog>
              )}
              {sponsoring && (
                <SponsorshipForm
                  path={path}
                  onClose={() => setSponsoring(false)}
                  onSaved={() => {
                    setSponsoring(false);
                    data.reload();
                  }}
                />
              )}
            </>
          );
        })()}
    </section>
  );
}
