'use client';
import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import type { Builder } from '../academic/types';
import type { Detail } from './school-batch-types';
import { adminHref } from '@/lib/platform/domains';
import { localTime } from '@/lib/lms/live-policy';
import { useAdminData } from '../client';
import { State, Pill, Pager } from '../Primitives';
import { Field } from '../academic/forms';
import { BatchForm } from './SchoolBatchForm';
import { InstructorAssignments, BatchStudents } from './SchoolBatchPeople';
export function BatchWorkspace({
  course,
  batchRef,
  onBack,
  onChanged,
}: {
  course: Builder;
  batchRef: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const router = useRouter(),
    search = useSearchParams();
  const path = `school-batches/${course.ref}/${batchRef}`,
    [page, setPage] = useState(1),
    [sessionFilter, setSessionFilter] = useState('UPCOMING'),
    data = useAdminData<Detail>(
      `${path}?${new URLSearchParams({ page: String(page), sessions: sessionFilter })}`,
      search.get('session') || '',
    ),
    [edit, setEdit] = useState(false),
    [tab, setTab] = useState('Overview');
  function schedule(
    section: string,
    timezone: string | null,
    occurrence?: string,
  ) {
    const q = new URLSearchParams(search.toString());
    q.set('session', section);
    if (occurrence) q.set('occurrence', occurrence);
    else q.delete('occurrence');
    q.set('sessionTab', 'Batch Scheduling');
    if (timezone) q.set('batchTimezone', timezone);
    router.push(`${adminHref(`/admin/courses/${course.ref}`)}?${q}`, {
      scroll: false,
    });
  }
  return (
    <>
      <button className="admin-text-link" onClick={onBack}>
        ← All Course Batches
      </button>
      <State {...data} />
      {data.data &&
        (() => {
          const b = data.data;
          return (
            <>
              <header className="admin-detail-heading">
                <div>
                  <h3>{b.name}</h3>
                  <p>
                    {b.schoolName || 'School not recorded'} · {b.code}
                  </p>
                </div>
                <Pill>{b.status}</Pill>
                <button
                  className="admin-button secondary"
                  onClick={() => setEdit(true)}
                >
                  Edit Batch
                </button>
              </header>
              <div
                className="admin-tabs school-batch-tabs"
                role="group"
                aria-label="Batch workspace"
              >
                {[
                  'Overview',
                  'Instructors',
                  'Scheduled Sessions',
                  ...(b.canStudents ? ['Students'] : []),
                  'Registration Readiness',
                ].map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => setTab(t)}
                  >
                    {t === 'Students'
                      ? 'View Students'
                      : t === 'Registration Readiness'
                        ? 'Prepare Registration'
                        : t}
                  </button>
                ))}
              </div>
              {tab === 'Overview' && (
                <section className="admin-card">
                  <h3>Batch details</h3>
                  <dl className="admin-key-values">
                    {[
                      ['Program', b.programTitle || 'Independent Course'],
                      ['Course', b.courseTitle],
                      ['School', b.schoolName || 'Not recorded'],
                      ['Timezone', b.timezone || 'Not recorded'],
                      [
                        'Starts',
                        b.startsAt
                          ? localTime(b.startsAt, b.timezone || 'UTC')
                          : 'Not set',
                      ],
                      [
                        'Ends',
                        b.endsAt
                          ? localTime(b.endsAt, b.timezone || 'UTC')
                          : 'Not set',
                      ],
                      ['Active memberships', b.students],
                      ['Members with valid Course Enrollment', b.enrolled],
                      ['Batch LMS setting', b.access ? 'Enabled' : 'Disabled'],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>
                    Membership counts do not certify Course Enrollment or LMS
                    entitlement. This workspace does not enroll students.
                  </p>
                  <button
                    className="admin-button secondary"
                    onClick={() => setTab('Instructors')}
                  >
                    Assign Instructor
                  </button>
                  <button
                    className="admin-button secondary"
                    onClick={() => setTab('Scheduled Sessions')}
                  >
                    View Scheduled Sessions
                  </button>
                </section>
              )}
              {tab === 'Instructors' && (
                <InstructorAssignments
                  courseRef={course.ref}
                  batch={b}
                  onSaved={data.reload}
                />
              )}
              {tab === 'Scheduled Sessions' && (
                <section className="admin-card">
                  <h3>Scheduled Sessions</h3>
                  <Field label="Session view">
                    <select
                      value={sessionFilter}
                      onChange={(e) => {
                        setSessionFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="UPCOMING">
                        Upcoming scheduled classes
                      </option>
                      <option value="HISTORY">Past and held classes</option>
                      <option value="ALL">
                        All classes, including cancelled
                      </option>
                    </select>
                  </Field>
                  {b.canSchedule ? (
                    <form
                      className="admin-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        schedule(String(f.get('section')), b.timezone);
                      }}
                    >
                      <Field label="Curriculum session to schedule">
                        <select name="section" required>
                          <option value="">Choose an existing session</option>
                          {b.sections.map((s) => (
                            <option key={s.ref} value={s.ref}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <button
                        className="admin-button"
                        disabled={!b.sections.length}
                      >
                        Schedule Session
                      </button>
                      {!b.sections.length && (
                        <p>
                          Add curriculum in the Course’s Curriculum tab first.
                        </p>
                      )}
                    </form>
                  ) : (
                    <p>Scheduling requires additional Academic permission.</p>
                  )}
                  <ul className="learning-context-list">
                    {b.sessions.rows.map((s) => (
                      <li className="learning-context-row" key={s.ref}>
                        <div>
                          <strong>{s.title}</strong>
                          <p>
                            {localTime(s.startsAt, b.timezone || 'UTC')} ·{' '}
                            {b.timezone || 'UTC'}
                          </p>
                          <Pill>{s.status}</Pill>
                          <p>
                            {s.published
                              ? 'Live access published'
                              : 'Live access not published'}
                          </p>
                        </div>
                        {b.canSchedule && s.sectionRef && s.guided && (
                          <button
                            className="admin-button secondary"
                            onClick={() =>
                              schedule(s.sectionRef!, b.timezone, s.ref)
                            }
                          >
                            Open session workspace
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  {!b.sessions.total && (
                    <p>
                      No scheduled sessions. Choose curriculum above to schedule
                      this Batch.
                    </p>
                  )}
                  <Pager
                    page={b.sessions.page}
                    total={b.sessions.total}
                    onPage={setPage}
                  />
                </section>
              )}
              {tab === 'Students' && b.canStudents && (
                <BatchStudents path={path} />
              )}
              {tab === 'Registration Readiness' && (
                <section className="admin-card">
                  <h3>Registration readiness</h3>
                  <ul>
                    <li>
                      School metadata:{' '}
                      {b.readiness.school ? 'Recorded' : 'Missing'}
                    </li>
                    <li>
                      Batch dates: {b.readiness.dates ? 'Recorded' : 'Missing'}
                    </li>
                    <li>
                      Timezone: {b.readiness.timezone ? 'Recorded' : 'Missing'}
                    </li>
                    <li>
                      Instructor coverage:{' '}
                      {b.readiness.instructorCoverage ? 'Assigned' : 'Missing'}
                    </li>
                  </ul>
                  <p>
                    Registration is not available in Sprint 03. No token,
                    registration link, Enrollment or Marketplace entitlement has
                    been created. These checks are informational, not
                    registration approval.
                  </p>
                </section>
              )}
              {edit && (
                <BatchForm
                  course={course}
                  initial={b}
                  onClose={() => setEdit(false)}
                  onSaved={() => {
                    setEdit(false);
                    data.reload();
                    onChanged();
                  }}
                />
              )}
            </>
          );
        })()}
    </>
  );
}
