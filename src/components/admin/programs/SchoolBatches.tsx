'use client';
import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import type { Builder } from '../academic/types';
import { adminHref } from '@/lib/platform/domains';
import { localTime } from '@/lib/lms/live-policy';
import { useAdminAccess } from '../AdminShell';
import { useAdminData } from '../client';
import { State, Pill, Pager } from '../Primitives';
import { Field } from '../academic/forms';
import type { List } from './school-batch-types';
import { BatchForm } from './SchoolBatchForm';
import { BatchWorkspace } from './SchoolBatchWorkspace';
export function SchoolBatches({ course }: { course: Builder }) {
  const { permissions } = useAdminAccess(),
    search = useSearchParams(),
    router = useRouter();
  const path = `school-batches/${course.ref}`;
  const [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [creating, setCreating] = useState(false);
  const can = permissions.includes('BATCHES_MANAGE');
  const list = useAdminData<List>(
    can
      ? `${path}?${new URLSearchParams({ q, status, page: String(page) })}`
      : null,
  );
  const chosen = search.get('batch');
  function choose(ref: string | null) {
    const next = new URLSearchParams(search.toString());
    next.set('tab', 'batches');
    next.delete('session');
    next.delete('sessionTab');
    if (ref) next.set('batch', ref);
    else next.delete('batch');
    router.push(`${adminHref(`/admin/courses/${course.ref}`)}?${next}`, {
      scroll: false,
    });
  }
  if (!can)
    return (
      <section className="admin-card">
        <h2>School Batches</h2>
        <p>
          Batch management requires Batches permission. Curriculum access does
          not grant Batch access.
        </p>
      </section>
    );
  return (
    <section className="school-batches">
      <header className="admin-card-heading">
        <div>
          <h2>School Batches</h2>
          <p>
            {course.programTitle || 'Independent Course'} / {course.title}
          </p>
        </div>
        <button
          className="admin-button"
          disabled={!course.programRef}
          onClick={() => setCreating(true)}
        >
          Create School Batch
        </button>
      </header>
      {!course.programRef && (
        <p>Assign this Course to a Program before creating a school Batch.</p>
      )}
      {chosen ? (
        <BatchWorkspace
          course={course}
          batchRef={chosen}
          onBack={() => choose(null)}
          onChanged={list.reload}
        />
      ) : (
        <>
          <p>
            One curriculum, multiple school Batches. Creating or activating a
            Batch grants no Enrollment or student access.
          </p>
          <div className="school-batch-filters">
            <Field label="Search school Batches">
              <input
                value={q}
                maxLength={100}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </Field>
            <Field label="Batch status">
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {['PLANNED', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <State {...list} />
          {list.data && (
            <>
              <div className="school-batch-grid">
                {list.data.rows.map((b) => (
                  <article className="admin-card" key={b.ref}>
                    <h3>{b.name}</h3>
                    <p>
                      {b.school || 'School not recorded'} · {b.code}
                    </p>
                    <Pill>{b.status}</Pill>
                    <p>
                      {b.startsAt
                        ? new Date(b.startsAt).toLocaleDateString('en-GB', {
                            timeZone: b.timezone || 'UTC',
                          })
                        : 'Start not set'}{' '}
                      –{' '}
                      {b.endsAt
                        ? new Date(b.endsAt).toLocaleDateString('en-GB', {
                            timeZone: b.timezone || 'UTC',
                          })
                        : 'End not set'}{' '}
                      · {b.timezone || 'Timezone not recorded'}
                    </p>
                    <p>
                      {b.students} active memberships · {b.enrolled} valid
                      Course Enrollments · {b.instructors} assigned instructors
                    </p>
                    <p>
                      Batch LMS setting: {b.access ? 'Enabled' : 'Disabled'}
                    </p>
                    <p>
                      {b.next
                        ? `Next: ${b.next.title} · ${localTime(b.next.startsAt, b.timezone || 'UTC')}`
                        : 'No upcoming scheduled class'}
                    </p>
                    <button
                      className="admin-button secondary"
                      onClick={() => choose(b.ref)}
                    >
                      Open {b.code}
                    </button>
                  </article>
                ))}
              </div>
              {!list.data.total && (
                <p className="admin-empty">
                  No directly associated Batches match. Create the first school
                  Batch for this Course.
                </p>
              )}
              <Pager
                page={list.data.page}
                total={list.data.total}
                onPage={setPage}
              />
            </>
          )}
        </>
      )}
      {creating && (
        <BatchForm
          course={course}
          onClose={() => setCreating(false)}
          onSaved={(ref) => {
            setCreating(false);
            list.reload();
            choose(ref);
          }}
        />
      )}
    </section>
  );
}
