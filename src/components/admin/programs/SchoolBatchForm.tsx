'use client';
import { useState } from 'react';
import type { Builder } from '../academic/types';
import type { Detail, Teachers } from './school-batch-types';
import { localTime } from '@/lib/lms/live-policy';
import { useAdminData, useAdminMutation } from '../client';
import { State, Pager, AdminDialog } from '../Primitives';
import { Field, FormActions } from '../academic/forms';
export function BatchForm({
  course,
  initial,
  onClose,
  onSaved,
}: {
  course: Builder;
  initial?: Detail;
  onClose: () => void;
  onSaved: (ref: string) => void;
}) {
  const path = `school-batches/${course.ref}`,
    mutation = useAdminMutation(() => {});
  const [teacherSearch, setTeacherSearch] = useState(''),
    [teacherPage, setTeacherPage] = useState(1),
    [teachers, setTeachers] = useState<Record<string, string>>({});
  const candidates = useAdminData<Teachers>(
    !initial
      ? `${path}/instructors?${new URLSearchParams({ q: teacherSearch, page: String(teacherPage) })}`
      : null,
  );
  return (
    <AdminDialog
      title={initial ? 'Edit School Batch' : 'Create School Batch'}
      onClose={onClose}
    >
      <form
        className="admin-form school-batch-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            r = await mutation.save(
              `${path}${initial ? `/${initial.ref}` : ''}`,
              {
                schoolName: f.get('schoolName'),
                name: f.get('name'),
                code: f.get('code'),
                status: f.get('status'),
                timezone: f.get('timezone'),
                localStart: f.get('start'),
                localEnd: f.get('end'),
                revision: initial?.revision || null,
                instructorRefs: Object.keys(teachers),
              },
            );
          if (r?.ref) onSaved(r.ref);
        }}
      >
        <p>
          {course.programTitle} / {course.title}
        </p>
        <p>
          Program and Course come from this workspace and cannot be reassigned
          here.
        </p>
        <Field label="School name">
          <input
            required
            name="schoolName"
            maxLength={160}
            defaultValue={initial?.schoolName || ''}
          />
        </Field>
        <p className="admin-muted">
          A display name for this Batch, not a shared institution identity.
        </p>
        <Field label="Batch name">
          <input
            required
            name="name"
            maxLength={160}
            defaultValue={initial?.name || ''}
          />
        </Field>
        <Field label="Unique batch code">
          <input
            required
            name="code"
            minLength={3}
            maxLength={40}
            pattern="[A-Z0-9][A-Z0-9_-]{2,39}"
            defaultValue={initial?.code || ''}
          />
        </Field>
        <Field label="Timezone (IANA name)">
          <input
            required
            name="timezone"
            maxLength={100}
            defaultValue={initial?.timezone || 'Asia/Kolkata'}
          />
        </Field>
        <Field label="Batch starts (local date and time)">
          <input
            required
            type="datetime-local"
            name="start"
            defaultValue={
              initial?.startsAt
                ? localTime(initial.startsAt, initial.timezone || 'UTC')
                : ''
            }
          />
        </Field>
        <Field label="Batch ends (local date and time)">
          <input
            required
            type="datetime-local"
            name="end"
            defaultValue={
              initial?.endsAt
                ? localTime(initial.endsAt, initial.timezone || 'UTC')
                : ''
            }
          />
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={initial?.status || 'PLANNED'}>
            {['PLANNED', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <p>
          LMS access remains {initial?.access ? 'enabled' : 'disabled'}.
          Existing entitlement and Enrollment gates remain mandatory. Capacity
          is not supported by current policy.
        </p>
        {!initial && (
          <section>
            <h3>Assigned instructors</h3>
            <Field label="Find instructors for this Batch">
              <input
                maxLength={100}
                value={teacherSearch}
                onChange={(e) => {
                  setTeacherSearch(e.target.value);
                  setTeacherPage(1);
                }}
              />
            </Field>
            <State {...candidates} />
            {candidates.data?.rows.map((i) => (
              <label key={i.ref}>
                <input
                  type="checkbox"
                  checked={!!teachers[i.ref]}
                  disabled={
                    mutation.busy ||
                    (!teachers[i.ref] && Object.keys(teachers).length >= 20)
                  }
                  onChange={(e) =>
                    setTeachers((prev) => {
                      const next = { ...prev };
                      if (e.target.checked) next[i.ref] = i.name;
                      else delete next[i.ref];
                      return next;
                    })
                  }
                />
                {i.name}
              </label>
            ))}
            {candidates.data && (
              <Pager
                page={candidates.data.page}
                total={candidates.data.total}
                onPage={setTeacherPage}
              />
            )}
            <p>
              {Object.keys(teachers).length} selected (up to 20 on creation).
              Additional assignments remain available in the Batch workspace.
            </p>
          </section>
        )}
        <p className="admin-muted">
          Use a unique uppercase code, a valid IANA timezone and an end after
          the start. Ambiguous DST times are rejected. If another administrator
          changed this Batch, close this editor and refresh before saving again.
        </p>
        <FormActions busy={mutation.busy} notice={mutation.notice} />
      </form>
    </AdminDialog>
  );
}
