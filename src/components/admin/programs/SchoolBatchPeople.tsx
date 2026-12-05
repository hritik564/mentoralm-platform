'use client';
import { useState } from 'react';
import type { Detail, Teachers, Students } from './school-batch-types';
import { useAdminData, useAdminMutation } from '../client';
import { State, Pager } from '../Primitives';
import { Field } from '../academic/forms';
export function InstructorAssignments({
  courseRef,
  batch,
  onSaved,
}: {
  courseRef: string;
  batch: Detail;
  onSaved: () => void;
}) {
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(''),
    mutation = useAdminMutation(onSaved);
  const data = useAdminData<Teachers>(
    `school-batches/${courseRef}/instructors?${new URLSearchParams({ q, page: String(page) })}`,
  );
  async function assign(ref: string, assigned: boolean) {
    await mutation.save(
      `school-batches/${courseRef}/${batch.ref}/instructors`,
      { revision: batch.revision, instructorRef: ref, assigned },
    );
  }
  return (
    <section className="admin-card">
      <h3>Assigned instructors</h3>
      <p>
        Removal is blocked while the instructor has an upcoming scheduled class.
        Reassign or cancel the class first. Teaching history is retained.
      </p>
      <ul>
        {batch.instructors.map((i) => (
          <li key={i.ref}>
            <strong>{i.name}</strong>{' '}
            <span>{i.upcoming} upcoming scheduled classes</span>{' '}
            <button
              className="admin-text-link"
              disabled={mutation.busy}
              onClick={() => assign(i.ref, false)}
            >
              Remove {i.name}
            </button>
            <p>
              {batch.sessions.rows
                .filter((s) => s.instructorRef === i.ref)
                .map((s) => s.title)
                .join(', ') || 'No sessions on this page'}
            </p>
          </li>
        ))}
      </ul>
      <p>Review Scheduled Sessions for affected classes across all pages.</p>
      <Field label="Search eligible instructors">
        <input
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
            setSelected('');
          }}
        />
      </Field>
      <State {...data} />
      <Field label="Eligible instructor">
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Choose an existing instructor</option>
          {data.data?.rows.map((i) => (
            <option key={i.ref} value={i.ref}>
              {i.name}
            </option>
          ))}
        </select>
      </Field>
      {data.data && (
        <Pager page={data.data.page} total={data.data.total} onPage={setPage} />
      )}
      <button
        className="admin-button"
        disabled={!selected || mutation.busy || data.loading}
        onClick={() => assign(selected, true)}
      >
        Assign Instructor
      </button>
      <p role="status">{mutation.notice}</p>
    </section>
  );
}
export function BatchStudents({ path }: { path: string }) {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    data = useAdminData<Students>(
      `${path}/students?${new URLSearchParams({ q, page: String(page) })}`,
    );
  return (
    <section className="admin-card">
      <h3>Batch students</h3>
      <Field label="Search Student ID">
        <input
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </Field>
      <State {...data} />
      <ul>
        {data.data?.rows.map((s) => (
          <li key={s.ref}>
            <strong>{s.name}</strong>
            <p>
              {s.studentId || 'Student ID not issued'} · {s.membership} ·{' '}
              {s.enrollment}
            </p>
          </li>
        ))}
      </ul>
      {data.data && (
        <Pager page={data.data.page} total={data.data.total} onPage={setPage} />
      )}
      <p>
        Read-only membership roster. Course Enrollment and LMS entitlement
        remain independent.
      </p>
    </section>
  );
}
