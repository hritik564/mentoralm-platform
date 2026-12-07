'use client';
import Link from 'next/link';
import { useState } from 'react';
import { adminHref } from '@/lib/platform/domains';
import { useAdminData, useAdminMutation } from '../client';
import { useAdminAccess } from '../AdminShell';
import { AdminDialog, DateTimeText, Pill, State } from '../Primitives';
import { Field } from './forms';
import type { Builder } from './types';

type Workspace = {
  course: { ref: string; title: string; programTitle: string | null };
  sections: Array<{
    ref: string;
    title: string;
    description: string | null;
    published: boolean;
  }>;
  instructors: Array<{ ref: string; name: string }>;
  batches: Array<{
    ref: string;
    name: string;
    description: string | null;
    status: string;
    startsAt: string | null;
    endsAt: string | null;
    timezone: string | null;
    seatLimit: number | null;
    students: number;
    instructors: number;
    schedules: Array<{
      title: string;
      curriculumSession: string | null;
      startsAt: string;
      endsAt: string;
      timezone: string;
      status: string;
      completedAt: string | null;
      recording: { state: string; dueAt: string | null };
      pdf: { state: string; dueAt: string | null };
    }>;
  }>;
};
type ScheduleDraft = {
  localStart: string;
  durationMinutes: number;
  instructorRef: string | null;
};

const steps = ['Batch details', 'Instructors', 'Session schedules', 'Review'];

export function CourseBatches({ course }: { course: Builder }) {
  const { permissions } = useAdminAccess();
  const canManage = permissions.includes('BATCHES_MANAGE');
  const [showWizard, setShowWizard] = useState(false),
    workspace = useAdminData<Workspace>(`academic/batches/${course.ref}`);
  return (
    <section className="phase1-course-batches">
      <div className="admin-card phase1-batch-heading">
        <div>
          <span className="academic-eyebrow">
            {course.programTitle || 'Independent Course'}
          </span>
          <h2>Batches for {course.title}</h2>
          <p>
            One Course curriculum can serve multiple Batches. Enrollment and LMS
            access remain separately authorized.
          </p>
        </div>
        {canManage && (
          <button
            className="admin-button"
            onClick={() => setShowWizard(true)}
            type="button"
          >
            Create Batch
          </button>
        )}
      </div>
      <State {...workspace} />
      {workspace.data && (
        <div className="phase1-batch-list">
          {workspace.data.batches.length ? (
            workspace.data.batches.map((batch) => (
              <article className="admin-card phase1-batch-card" key={batch.ref}>
                <div>
                  <h3>{batch.name}</h3>
                  {batch.description && <p>{batch.description}</p>}
                  <p className="admin-muted">
                    {batch.startsAt
                      ? `${new Date(batch.startsAt).toLocaleDateString()} – ${batch.endsAt ? new Date(batch.endsAt).toLocaleDateString() : 'End date not set'}`
                      : 'Dates to be announced'}
                    {batch.timezone ? ` · ${batch.timezone}` : ''}
                  </p>
                  <div className="phase1-batch-meta">
                    <Pill>{batch.status}</Pill>
                    <span>{batch.instructors} instructors</span>
                    <span>{batch.students} memberships</span>
                    <span>{batch.schedules.length} scheduled sessions</span>
                  </div>
                  {batch.schedules.map((schedule) => (
                    <div
                      className="phase1-batch-schedule"
                      key={`${schedule.title}:${schedule.startsAt}`}
                    >
                      <strong>
                        {schedule.curriculumSession || schedule.title}
                      </strong>
                      <span>
                        <DateTimeText
                          value={schedule.startsAt}
                          timezone={schedule.timezone}
                        />{' '}
                        · {schedule.status}
                      </span>
                      {schedule.completedAt ? (
                        <span>
                          Completed{' '}
                          <DateTimeText
                            value={schedule.completedAt}
                            timezone="UTC"
                          />{' '}
                          · Recording: {schedule.recording.state.toLowerCase()}
                          {schedule.recording.dueAt &&
                          schedule.recording.state !== 'AVAILABLE'
                            ? ' (due '
                            : ''}{' '}
                          {schedule.recording.dueAt &&
                            schedule.recording.state !== 'AVAILABLE' && (
                              <>
                                <DateTimeText
                                  value={schedule.recording.dueAt}
                                  timezone="UTC"
                                />
                                )
                              </>
                            )}
                          · PDF: {schedule.pdf.state.toLowerCase()}
                          {schedule.pdf.dueAt &&
                          schedule.pdf.state !== 'AVAILABLE'
                            ? ' (due '
                            : ''}
                          {schedule.pdf.dueAt &&
                            schedule.pdf.state !== 'AVAILABLE' && (
                              <>
                                <DateTimeText
                                  value={schedule.pdf.dueAt}
                                  timezone="UTC"
                                />
                                )
                              </>
                            )}
                        </span>
                      ) : (
                        <span>
                          Resource deadline starts after an Admin records actual
                          completion.
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <Link
                  className="admin-button secondary"
                  href={adminHref(`/admin/batches/${batch.ref}`)}
                >
                  Open Batch
                </Link>
              </article>
            ))
          ) : (
            <div className="admin-card phase1-batch-empty">
              <h3>No Batches yet</h3>
              <p>
                {canManage
                  ? 'Create an empty Batch now. Instructors, schedules, enrollment, and LMS access can be managed in their separate workflows.'
                  : 'Batch management permission is required to create or manage Batches.'}
              </p>
            </div>
          )}
        </div>
      )}
      {showWizard && workspace.data && canManage && (
        <BatchWizard
          data={workspace.data}
          onClose={() => setShowWizard(false)}
          onSaved={() => {
            setShowWizard(false);
            workspace.reload();
          }}
        />
      )}
    </section>
  );
}

function BatchWizard({
  data,
  onClose,
  onSaved,
}: {
  data: Workspace;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState(0),
    [name, setName] = useState(''),
    [description, setDescription] = useState(''),
    [timezone, setTimezone] = useState('Asia/Kolkata'),
    [startsAt, setStartsAt] = useState(''),
    [endsAt, setEndsAt] = useState(''),
    [seatLimit, setSeatLimit] = useState(''),
    [instructors, setInstructors] = useState<string[]>([]),
    [scheduled, setScheduled] = useState<Record<string, ScheduleDraft>>({}),
    [notice, setNotice] = useState(''),
    mutation = useAdminMutation(() => {});

  async function create() {
    const schedules = Object.entries(scheduled).map(([sectionRef, value]) => ({
      sectionRef,
      ...value,
    }));
    const result = await mutation.save('academic/batches/wizard', {
      courseRef: data.course.ref,
      name,
      description: description.trim() || null,
      timezone,
      startsAt: startsAt || null,
      endsAt: endsAt || null,
      seatLimit: seatLimit ? Number(seatLimit) : null,
      instructorRefs: instructors,
      schedules,
    });
    if (result?.ref) onSaved();
  }

  return (
    <AdminDialog title="Create Batch" onClose={onClose}>
      <div className="phase1-batch-wizard">
        <p className="academic-eyebrow">
          {data.course.title} · Step {step + 1} of {steps.length}
        </p>
        <ol className="phase1-batch-steps" aria-label="Batch setup steps">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined}>
              <span>{index + 1}</span> {label}
            </li>
          ))}
        </ol>
        {step === 0 && (
          <div className="admin-form">
            <Field label="Batch name">
              <input
                autoFocus
                maxLength={160}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. KPS 1"
              />
            </Field>
            <Field label="Description (optional)">
              <textarea
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
            <Field label="Timezone (IANA name)">
              <input
                maxLength={80}
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
              />
            </Field>
            <div className="phase1-batch-date-grid">
              <Field label="Start date (optional)">
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                />
              </Field>
              <Field label="End date (optional)">
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                />
              </Field>
            </div>
            <Field label="Seat limit (optional)">
              <input
                type="number"
                min="1"
                max="10000"
                value={seatLimit}
                onChange={(event) => setSeatLimit(event.target.value)}
              />
            </Field>
          </div>
        )}
        {step === 1 && (
          <section className="phase1-batch-choice-list">
            <h3>Assign instructors (optional)</h3>
            <p>Only existing verified Instructor accounts can be assigned.</p>
            {data.instructors.map((instructor) => (
              <label key={instructor.ref}>
                <input
                  type="checkbox"
                  checked={instructors.includes(instructor.ref)}
                  onChange={(event) =>
                    setInstructors((current) =>
                      event.target.checked
                        ? [...current, instructor.ref]
                        : current.filter((ref) => ref !== instructor.ref),
                    )
                  }
                />
                <span>{instructor.name}</span>
              </label>
            ))}
            {!data.instructors.length && (
              <p>No existing Instructor accounts are available.</p>
            )}
          </section>
        )}
        {step === 2 && (
          <section className="phase1-batch-schedules">
            <h3>Schedule curriculum Sessions (optional)</h3>
            <p>
              Dates can be added now or later. A schedule is linked directly to
              this Course’s curriculum Session and stays unpublished.
            </p>
            {data.sections.length ? (
              data.sections.map((section) => {
                const draft = scheduled[section.ref];
                return (
                  <fieldset key={section.ref}>
                    <legend>
                      <label>
                        <input
                          type="checkbox"
                          checked={!!draft}
                          onChange={(event) =>
                            setScheduled((current) => {
                              if (!event.target.checked) {
                                const next = { ...current };
                                delete next[section.ref];
                                return next;
                              }
                              return {
                                ...current,
                                [section.ref]: {
                                  localStart: '',
                                  durationMinutes: 60,
                                  instructorRef: null,
                                },
                              };
                            })
                          }
                        />
                        <strong>{section.title}</strong>
                      </label>
                    </legend>
                    {draft && (
                      <div className="phase1-batch-date-grid">
                        <Field label="Start date and time">
                          <input
                            type="datetime-local"
                            required
                            value={draft.localStart}
                            onChange={(event) =>
                              setScheduled((current) => ({
                                ...current,
                                [section.ref]: {
                                  ...draft,
                                  localStart: event.target.value,
                                },
                              }))
                            }
                          />
                        </Field>
                        <Field label="Duration in minutes">
                          <input
                            type="number"
                            min={15}
                            max={600}
                            required
                            value={draft.durationMinutes}
                            onChange={(event) =>
                              setScheduled((current) => ({
                                ...current,
                                [section.ref]: {
                                  ...draft,
                                  durationMinutes: Number(event.target.value),
                                },
                              }))
                            }
                          />
                        </Field>
                        <Field label="Instructor (optional)">
                          <select
                            value={draft.instructorRef || ''}
                            onChange={(event) =>
                              setScheduled((current) => ({
                                ...current,
                                [section.ref]: {
                                  ...draft,
                                  instructorRef: event.target.value || null,
                                },
                              }))
                            }
                          >
                            <option value="">Unassigned</option>
                            {data.instructors
                              .filter((instructor) =>
                                instructors.includes(instructor.ref),
                              )
                              .map((instructor) => (
                                <option
                                  key={instructor.ref}
                                  value={instructor.ref}
                                >
                                  {instructor.name}
                                </option>
                              ))}
                          </select>
                        </Field>
                      </div>
                    )}
                  </fieldset>
                );
              })
            ) : (
              <p>Add curriculum Sessions before scheduling this Batch.</p>
            )}
          </section>
        )}
        {step === 3 && (
          <section className="phase1-batch-review">
            <h3>Review and create</h3>
            <dl>
              <div>
                <dt>Course</dt>
                <dd>{data.course.title}</dd>
              </div>
              <div>
                <dt>Batch</dt>
                <dd>{name}</dd>
              </div>
              <div>
                <dt>Dates</dt>
                <dd>
                  {startsAt
                    ? `${startsAt}${endsAt ? ` to ${endsAt}` : ''}`
                    : 'To be announced'}
                </dd>
              </div>
              <div>
                <dt>Instructors</dt>
                <dd>
                  {instructors.length
                    ? instructors
                        .map(
                          (ref) =>
                            data.instructors.find(
                              (instructor) => instructor.ref === ref,
                            )?.name || '',
                        )
                        .filter(Boolean)
                        .join(', ')
                    : 'None assigned'}
                </dd>
              </div>
              <div>
                <dt>Schedules</dt>
                <dd>
                  {Object.keys(scheduled).length
                    ? Object.entries(scheduled)
                        .map(([ref, value]) => {
                          const section = data.sections.find(
                            (row) => row.ref === ref,
                          );
                          return `${section?.title || 'Session'} · ${value.localStart || 'time required'}`;
                        })
                        .join('; ')
                    : 'None — all published curriculum will show as Date to be announced'}
                </dd>
              </div>
              <div>
                <dt>Student access</dt>
                <dd>Disabled until separately authorized</dd>
              </div>
            </dl>
          </section>
        )}
        {notice && <p role="status">{notice}</p>}
        <div className="admin-form-actions">
          {step > 0 && (
            <button
              className="admin-button secondary"
              type="button"
              disabled={mutation.busy}
              onClick={() => setStep((value) => value - 1)}
            >
              Back
            </button>
          )}
          {step < 3 ? (
            <button
              className="admin-button"
              type="button"
              disabled={
                mutation.busy ||
                (step === 0 && !name.trim()) ||
                (step === 2 &&
                  Object.values(scheduled).some((value) => !value.localStart))
              }
              onClick={() => {
                setNotice('');
                setStep((value) => value + 1);
              }}
            >
              {step === 1 || step === 2 ? 'Continue' : 'Next'}
            </button>
          ) : (
            <button
              className="admin-button"
              type="button"
              disabled={mutation.busy || !name.trim()}
              onClick={() => void create()}
            >
              {mutation.busy ? 'Creating…' : 'Create Batch'}
            </button>
          )}
          <button
            className="admin-button secondary"
            type="button"
            disabled={mutation.busy}
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
        {mutation.notice && <p role="alert">{mutation.notice}</p>}
      </div>
    </AdminDialog>
  );
}
