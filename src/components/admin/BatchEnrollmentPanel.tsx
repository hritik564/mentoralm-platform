'use client';
import { useState } from 'react';
import { adminRequest, useAdminData } from './client';
import { Field } from './academic/forms';
import { Pill, State } from './Primitives';
import type { StudentList } from './types';

type Summary = {
  membershipCount: number;
  lmsAccessEnabled: boolean;
  coursePublished: boolean;
  admissionReady: boolean;
};

export function BatchEnrollmentPanel({
  batchRef,
  onSaved,
}: {
  batchRef: string;
  onSaved: () => void;
}) {
  const [q, setQ] = useState(''),
    [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    summary = useAdminData<Summary>(`academic/batches/${batchRef}/enrollment`),
    students = useAdminData<StudentList>(
      q.trim() ? `students?q=${encodeURIComponent(q.trim())}` : null,
    );

  async function addStudent() {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await adminRequest(`academic/batches/${batchRef}/enrollment/existing`, {
        studentRefs: [selected],
      });
      setSelected('');
      setNotice('Student added to the Batch and Course.');
      summary.reload();
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to enroll student.',
      );
    } finally {
      setBusy(false);
    }
  }

  const ready = summary.data?.admissionReady;
  return (
    <section className="admin-card batch-enrollment-panel">
      <header className="admin-card-heading">
        <div>
          <h2>Enroll an existing student</h2>
          <p className="admin-muted">
            Add a registered student to this Batch and its Course.
          </p>
        </div>
        <Pill>{ready ? 'LMS gates ready' : 'LMS access gated'}</Pill>
      </header>
      <p className="admin-callout">
        The Course must be published and this Batch must be active with LMS
        access enabled. Marketplace purchase requirements and explicit student
        access restrictions remain enforced.
      </p>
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
      <Field label="Registered student">
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Choose a student</option>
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
        onClick={() => void addStudent()}
      >
        {busy ? 'Adding…' : 'Add to Batch and Course'}
      </button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <p className="admin-muted">
        {summary.data?.membershipCount ?? '—'} active Batch memberships
      </p>
      <State
        loading={summary.loading}
        error={summary.error}
        reload={summary.reload}
      />
    </section>
  );
}
