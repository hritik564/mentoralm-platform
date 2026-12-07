'use client';
import { useAdminMutation } from '../client';
import { AdminDialog } from '../Primitives';
import { Field } from '../academic/forms';
import type { ProgramDetail, Programs } from '../academic/types';
import { programThumbnailPaths } from '@/lib/admin/academic/program-options';

type EditableProgram = ProgramDetail | Programs['rows'][number];

export function ProgramMetadataEditor({
  program,
  onClose,
  onSaved,
}: {
  program: EditableProgram;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useAdminMutation(onSaved);
  return (
    <AdminDialog title="Edit Program" onClose={onClose}>
      <form
        className="admin-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await mutation.save(
            `academic/programs/${program.ref}`,
            {
              title: form.get('title'),
              description: String(form.get('description') || '').trim() || null,
              thumbnailPath: String(form.get('thumbnailPath') || '') || null,
            },
          );
          if (result?.ref) onClose();
        }}
      >
        <Field label="Program name">
          <input
            name="title"
            defaultValue={program.title}
            required
            maxLength={160}
            autoComplete="off"
          />
        </Field>
        <Field label="Description (optional)">
          <textarea
            name="description"
            defaultValue={program.description || ''}
            maxLength={2000}
            rows={4}
          />
        </Field>
        <Field label="Thumbnail (optional)">
          <select
            name="thumbnailPath"
            defaultValue={program.thumbnailPath || ''}
          >
            <option value="">No thumbnail</option>
            {programThumbnailPaths.map((path) => (
              <option key={path} value={path}>
                {path.split('/').at(-1)?.replace('.webp', '')}
              </option>
            ))}
          </select>
        </Field>
        <p className="admin-muted">
          Courses keep their own curriculum and publication state. Editing a
          Program does not publish Courses or change learner access.
        </p>
        {mutation.notice && (
          <p role="alert" className="academic-notice">
            {mutation.notice}
          </p>
        )}
        <div className="academic-actions">
          <button
            className="admin-button secondary"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="admin-button"
            type="submit"
            disabled={mutation.busy}
          >
            {mutation.busy ? 'Saving…' : 'Save Program'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
