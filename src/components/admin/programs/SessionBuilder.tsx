'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { adminHref } from '@/lib/platform/domains';
import type { GuidedSessions } from '@/lib/admin/guided-sessions';
import type { Builder } from '../academic/types';
import { localTime } from '@/lib/lms/live-policy';
import { useAdminData, useAdminMutation } from '../client';
import { AdminDialog, State, Tabs, Pill } from '../Primitives';
import { Field, FormActions } from '../academic/forms';
type View = Awaited<ReturnType<GuidedSessions['view']>>;
const tabs = [
  'Session Details',
  'Teaching Content',
  'Batch Scheduling',
  'Live Class Access',
  'Publication & Student Preview',
];
export function SessionBuilder({
  courseRef,
  section,
  onClose,
  onSaved,
  onItem,
  onContent,
  initialTab,
  onTabChange,
  initialBatch,
  initialTimezone,
  initialSchedule,
  fullPage = false,
}: {
  courseRef: string;
  section: Builder['sections'][number];
  onClose: () => void;
  onSaved: () => void;
  onItem: (item: { section: string; ref: string }) => void;
  onContent: () => void;
  initialTab?: string;
  initialBatch?: string;
  initialTimezone?: string;
  initialSchedule?: string;
  onTabChange?: (tab: string) => void;
  fullPage?: boolean;
}) {
  const [specificOccurrence, setSpecificOccurrence] = useState(initialSchedule);
  const scoped = !!initialBatch || !!initialSchedule;
  const path = `session-builder/${courseRef}/${section.ref}`,
    query = new URLSearchParams({
      ...(initialBatch ? { batch: initialBatch } : {}),
      ...(specificOccurrence ? { occurrence: specificOccurrence } : {}),
    }),
    data = useAdminData<View>(query.size ? `${path}?${query}` : path);
  const mutation = useAdminMutation(() => {
    data.reload();
    onSaved();
  });
  const [tab, setTabState] = useState(initialTab || tabs[0]),
    [batch, setBatch] = useState(initialBatch || ''),
    [selected, setSelected] = useState<string | null>(initialSchedule || null),
    [requestId, setRequestId] = useState(() => crypto.randomUUID()),
    [notice, setNotice] = useState('');
  function setTab(value: string) {
    setTabState(value);
    onTabChange?.(value);
    if (fullPage) {
      const id = `section-${value.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  }
  const busy = mutation.busy || data.loading;
  const v = data.data,
    row = v?.schedules.find((s) => s.ref === selected);
  useEffect(() => {
    if (!fullPage || !v || !initialTab) return;
    const id = `section-${initialTab.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
    document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  }, [fullPage, initialTab, v]);
  function choose(ref: string) {
    if (!ref) setRequestId(crypto.randomUUID());
    const r = v?.schedules.find((s) => s.ref === ref);
    setSpecificOccurrence(scoped ? ref || undefined : undefined);
    setSelected(ref || null);
    setBatch(r?.batchRef || initialBatch || '');
  }
  async function classStatus(status: 'HELD' | 'CANCELLED') {
    if (!row) return;
    await mutation.save(`${path}/schedule/${row.ref}`, {
      requestId: row.requestId,
      revision: row.revision,
      batchRef: row.batchRef,
      itemRef: row.itemRef,
      instructorRef: row.instructorRef,
      localStart: localTime(row.startsAt, row.timezone),
      timezone: row.timezone,
      durationMinutes: Math.round(
        (Date.parse(row.endsAt) - Date.parse(row.startsAt)) / 60000,
      ),
      status,
    });
  }
  function newClass() {
    setSpecificOccurrence(undefined);
    setSelected(null);
    setBatch(initialBatch || '');
    setRequestId(crypto.randomUUID());
    setTab(tabs[2]);
  }
  return (
    <SessionBuilderFrame
      fullPage={fullPage}
      title={`Session: ${section.title}`}
      courseRef={courseRef}
      onClose={onClose}
    >
      <State {...data} />
      {v && (
        <div className="academic-editor session-builder">
          <p className="admin-eyebrow">
            {v.programTitle || 'Independent Course'} / {v.courseTitle}
          </p>
          <p>
            Build teaching content, schedule each Batch, then explicitly publish
            class access. Curriculum and live-class visibility are separate.
          </p>
          <Tabs
            labels={tabs}
            active={tab}
            onChange={setTab}
            variant={fullPage ? 'stacked' : 'tabs'}
          >
            {(active) => (
              <>
                {active === tabs[0] && (
                  <form
                    className="admin-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await mutation.save(
                        `academic/courses/${courseRef}/sections/${section.ref}`,
                        {
                          title: f.get('title'),
                          description: f.get('description') || null,
                          objectives: String(f.get('objectives') || '')
                            .split('\n')
                            .map((x) => x.trim())
                            .filter(Boolean),
                          published: v.section.published,
                        },
                      );
                    }}
                  >
                    <Field label="Session title">
                      <input
                        name="title"
                        required
                        maxLength={160}
                        defaultValue={v.section.title}
                      />
                    </Field>
                    <Field label="Description">
                      <textarea
                        name="description"
                        maxLength={2000}
                        defaultValue={v.section.description || ''}
                      />
                    </Field>
                    <Field label="Learning objectives (one per line, up to 12)">
                      <textarea
                        name="objectives"
                        maxLength={3600}
                        defaultValue={v.section.objectives.join('\n')}
                      />
                    </Field>
                    <FormActions busy={busy} notice={mutation.notice} />
                  </form>
                )}
                {active === tabs[1] && (
                  <section>
                    <h3>Teaching Content</h3>
                    <p>
                      Configure content before publishing. Draft content remains
                      hidden.
                    </p>
                    <ul className="learning-context-list">
                      {v.items.map((i) => (
                        <li key={i.ref} className="learning-context-row">
                          <div>
                            <strong>{i.title}</strong>
                            <p>
                              {i.type.replaceAll('_', ' ')} ·{' '}
                              {i.published ? 'Published' : 'Draft'}
                            </p>
                          </div>
                          <button
                            className="admin-button secondary"
                            onClick={() =>
                              onItem({ section: section.ref, ref: i.ref })
                            }
                          >
                            Edit content
                            <span className="sr-only"> {i.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button className="admin-button" onClick={onContent}>
                      Add Content
                    </button>
                  </section>
                )}
                {active === tabs[2] && (
                  <section>
                    <h3>Batch Scheduling</h3>
                    <p>
                      Schedule this curriculum Session for each Batch without
                      copying it. Add an optional live-class learning item only
                      when the course needs one. Live links always start
                      unpublished.
                    </p>
                    {!v.manage ? (
                      <p>Your permissions do not include Batch scheduling.</p>
                    ) : (
                      <>
                        <button
                          className="admin-button secondary"
                          onClick={newClass}
                        >
                          New Batch schedule
                        </button>
                        <Field label="Schedule to edit">
                          <select
                            value={selected || ''}
                            onChange={(e) => choose(e.target.value)}
                          >
                            <option value="">New schedule</option>
                            {v.schedules
                              .filter((s) => s.guided)
                              .map((s) => (
                                <option key={s.ref} value={s.ref}>
                                  {s.batch} —{' '}
                                  {localTime(s.startsAt, s.timezone)} (
                                  {s.timezone})
                                </option>
                              ))}
                          </select>
                        </Field>
                        {row?.canMarkComplete && (
                          <button
                            className="admin-button secondary"
                            type="button"
                            disabled={busy}
                            onClick={() => classStatus('HELD')}
                          >
                            Mark class completed
                          </button>
                        )}
                        {row?.completedAt && (
                          <p>
                            Completed at{' '}
                            {new Date(row.completedAt).toLocaleString()}. The
                            completion time is audited; attendance is unchanged.
                          </p>
                        )}
                        {row?.published ? (
                          <div>
                            <p>
                              Marking a class completed records the actual
                              completion time, not attendance. It starts the
                              resource availability window independently of the
                              scheduled end.
                            </p>
                            <div className="academic-actions">
                              <button
                                className="admin-button secondary"
                                disabled={busy}
                                onClick={() => classStatus('CANCELLED')}
                              >
                                Cancel class
                              </button>
                            </div>
                            <p role="status">{mutation.notice}</p>
                          </div>
                        ) : (
                          <form
                            className="admin-form"
                            key={row?.revision || requestId}
                            onSubmit={async (e) => {
                              e.preventDefault();
                              setNotice('');
                              const f = new FormData(e.currentTarget);
                              const r = await mutation.save(
                                `${path}/schedule${row ? '/' + row.ref : ''}`,
                                {
                                  requestId: row?.requestId || requestId,
                                  ...(row ? { revision: row.revision } : {}),
                                  batchRef: batch,
                                  itemRef: f.get('item') || null,
                                  curriculumOnly: true,
                                  instructorRef: f.get('instructor') || null,
                                  localStart: `${f.get('date')}T${f.get('time')}`,
                                  timezone: f.get('timezone'),
                                  durationMinutes: Number(f.get('duration')),
                                  status: f.get('status'),
                                },
                              );
                              if (r?.ref) {
                                if (scoped) setSpecificOccurrence(r.ref);
                                setSelected(r.ref);
                                setTab(tabs[3]);
                                setNotice(
                                  'Live class scheduled. Next: add its Webinar.gg link, then review publication.',
                                );
                              }
                            }}
                          >
                            <Field label="Batch">
                              <select
                                required
                                value={batch}
                                disabled={!!row}
                                onChange={(e) => setBatch(e.target.value)}
                              >
                                <option value="">
                                  Choose an eligible Batch
                                </option>
                                {v.batches.map((b) => (
                                  <option key={b.ref} value={b.ref}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            </Field>
                            <Field label="Live class content">
                              <select
                                name="item"
                                defaultValue={row?.itemRef || ''}
                              >
                                <option value="">
                                  Use the curriculum Session itself
                                </option>
                                {v.items
                                  .filter((i) => i.type === 'LIVE_SESSION')
                                  .map((i) => (
                                    <option key={i.ref} value={i.ref}>
                                      {i.title} (
                                      {i.published ? 'Published' : 'Draft'})
                                    </option>
                                  ))}
                              </select>
                            </Field>
                            <Field label="Instructor">
                              <select
                                name="instructor"
                                defaultValue={row?.instructorRef || ''}
                              >
                                <option value="">Not assigned</option>
                                {v.batches
                                  .find((b) => b.ref === batch)
                                  ?.instructors.map((i) => (
                                    <option key={i.ref} value={i.ref}>
                                      {i.label}
                                    </option>
                                  ))}
                              </select>
                            </Field>
                            <div className="academic-form-grid">
                              <Field label="Start date">
                                <input
                                  name="date"
                                  type="date"
                                  required
                                  defaultValue={
                                    row
                                      ? localTime(
                                          row.startsAt,
                                          row.timezone,
                                        ).slice(0, 10)
                                      : ''
                                  }
                                />
                              </Field>
                              <Field label="Start time">
                                <input
                                  name="time"
                                  type="time"
                                  required
                                  defaultValue={
                                    row
                                      ? localTime(
                                          row.startsAt,
                                          row.timezone,
                                        ).slice(11)
                                      : ''
                                  }
                                />
                              </Field>
                            </div>
                            <Field label="Timezone (IANA name)">
                              <input
                                name="timezone"
                                required
                                maxLength={100}
                                defaultValue={
                                  row?.timezone ||
                                  initialTimezone ||
                                  Intl.DateTimeFormat().resolvedOptions()
                                    .timeZone ||
                                  'UTC'
                                }
                                aria-label="Timezone (IANA name)"
                                list="live-timezones"
                              />
                            </Field>
                            <datalist id="live-timezones">
                              {[
                                'Asia/Kolkata',
                                'UTC',
                                'Europe/London',
                                'America/New_York',
                              ].map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </datalist>

                            <Field label="Duration (minutes)">
                              <input
                                name="duration"
                                type="number"
                                min={5}
                                max={480}
                                required
                                defaultValue={
                                  row
                                    ? Math.round(
                                        (Date.parse(row.endsAt) -
                                          Date.parse(row.startsAt)) /
                                          60000,
                                      )
                                    : 60
                                }
                              />
                            </Field>
                            <Field label="Scheduling status">
                              <select
                                name="status"
                                defaultValue={row?.status || 'SCHEDULED'}
                              >
                                <option>SCHEDULED</option>
                                <option>CANCELLED</option>
                              </select>
                            </Field>
                            <p>
                              Ambiguous or nonexistent daylight-saving times are
                              rejected. Choose another time rather than guessing
                              an offset.
                            </p>
                            <FormActions busy={busy} notice={mutation.notice} />
                          </form>
                        )}
                      </>
                    )}
                  </section>
                )}
                {active === tabs[3] && (
                  <section>
                    <h3>Live Class Access</h3>
                    <p role="status">{notice}</p>
                    <Field label="Live class">
                      <select
                        value={selected || ''}
                        onChange={(e) => choose(e.target.value)}
                      >
                        <option value="">Choose a scheduled class</option>
                        {v.schedules
                          .filter((s) => s.guided)
                          .map((s) => (
                            <option key={s.ref} value={s.ref}>
                              {s.batch} — {localTime(s.startsAt, s.timezone)}
                            </option>
                          ))}
                      </select>
                    </Field>
                    {row && v.manage && (
                      <>
                        <Pill>
                          {row.published
                            ? 'LIVE ACCESS PUBLISHED'
                            : 'LIVE ACCESS DRAFT'}
                        </Pill>
                        <form
                          className="admin-form"
                          key={row.revision}
                          onSubmit={async (e) => {
                            e.preventDefault();
                            await mutation.save(`${path}/${row.ref}/access`, {
                              action: 'SAVE',
                              revision: row.revision,
                              meetingUrl:
                                new FormData(e.currentTarget).get('meeting') ||
                                null,
                            });
                          }}
                        >
                          <Field label="Webinar.gg meeting URL">
                            <input
                              name="meeting"
                              type="url"
                              maxLength={500}
                              required
                              disabled={row.published}
                              defaultValue={row.meetingUrl || ''}
                            />
                          </Field>
                          <p>
                            Only https://webinar.gg/ meeting paths are accepted;
                            no query parameters, fragments, redirects or
                            embedded pages. Saving a link does not publish it.
                          </p>
                          <button
                            className="admin-button"
                            disabled={busy || row.published}
                          >
                            Save private meeting link
                          </button>
                        </form>
                      </>
                    )}
                    <button
                      className="admin-button secondary"
                      onClick={() => setTab(tabs[4])}
                    >
                      Review student visibility
                    </button>
                    <p role="status">{mutation.notice}</p>
                  </section>
                )}
                {active === tabs[4] && (
                  <section>
                    <h3>Publication &amp; Student Preview</h3>
                    <p>
                      Join window: {v.joinEarlyMinutes} minutes before the
                      scheduled start until the scheduled end. Students must
                      also pass LMS entitlement, Course Enrollment and exact
                      Batch membership checks.
                    </p>
                    <p>
                      Course: {v.coursePublished ? 'Published' : 'Draft'} ·
                      Curriculum session:{' '}
                      {v.section.published ? 'Published' : 'Draft'}
                    </p>
                    <button
                      className="admin-button secondary"
                      disabled={busy}
                      onClick={() =>
                        mutation.save(
                          `academic/courses/${courseRef}/sections/${section.ref}`,
                          {
                            title: v.section.title,
                            description: v.section.description,
                            objectives: v.section.objectives,
                            published: !v.section.published,
                          },
                        )
                      }
                    >
                      {v.section.published
                        ? 'Unpublish Session'
                        : 'Publish Session'}
                    </button>
                    {!v.schedules.length && (
                      <p>
                        Session created. Next: schedule it for a Batch. A
                        curriculum session alone is not an upcoming live class.
                      </p>
                    )}
                    <ul className="learning-context-list">
                      {v.schedules.map((s) => {
                        const published = s.itemRef
                          ? v.items.find((i) => i.ref === s.itemRef)?.published
                          : v.section.published;
                        const reasons = [
                          !s.guided &&
                            'Use existing specialist tools for this legacy occurrence.',
                          !v.coursePublished && 'Publish the Course.',
                          !v.section.published &&
                            'Publish this curriculum session.',
                          s.itemRef &&
                            !published &&
                            'Configure and publish its live class content.',
                          !s.hasMeeting && 'Add a Webinar.gg link.',
                          s.status !== 'SCHEDULED' && 'Class is not scheduled.',
                          Date.parse(s.endsAt) <= Date.now() &&
                            'Class has ended.',
                        ].filter(Boolean);
                        return (
                          <li key={s.ref} className="learning-context-row">
                            <div>
                              <strong>{s.batch}</strong>
                              <p>
                                {localTime(s.startsAt, s.timezone)} (
                                {s.timezone}) · {s.status} ·{' '}
                                {s.published
                                  ? 'Live access published'
                                  : 'Live access draft'}
                              </p>
                              {reasons.length ? (
                                <ul>
                                  {reasons.map((reason) => (
                                    <li key={String(reason)}>{reason}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p>
                                  {s.published
                                    ? 'Visible only to eligible students in this Batch.'
                                    : 'Ready to publish for eligible students.'}
                                </p>
                              )}
                            </div>
                            {v.manage && s.guided && (
                              <button
                                className="admin-button secondary"
                                disabled={
                                  busy || (!s.published && reasons.length > 0)
                                }
                                onClick={() =>
                                  mutation.save(`${path}/${s.ref}/access`, {
                                    action: s.published
                                      ? 'UNPUBLISH'
                                      : 'PUBLISH',
                                    revision: s.revision,
                                  })
                                }
                              >
                                {s.published
                                  ? 'Unpublish Live Access'
                                  : 'Publish Live Access'}
                                <span className="sr-only"> for {s.batch}</span>
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <p role="status">{mutation.notice}</p>
                  </section>
                )}
              </>
            )}
          </Tabs>
        </div>
      )}
    </SessionBuilderFrame>
  );
}

function SessionBuilderFrame({
  fullPage,
  title,
  courseRef,
  onClose,
  children,
}: {
  fullPage: boolean;
  title: string;
  courseRef: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!fullPage)
    return (
      <AdminDialog title={title} onClose={onClose}>
        {children}
      </AdminDialog>
    );
  return (
    <section className="admin-session-management-page">
      <Link
        className="admin-back"
        href={adminHref(`/admin/courses/${courseRef}`)}
      >
        ← Back to Course
      </Link>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">Curriculum Session</p>
          <h1>{title}</h1>
        </div>
      </div>
      {children}
    </section>
  );
}
