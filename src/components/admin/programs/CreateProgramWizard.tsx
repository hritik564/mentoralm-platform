'use client';
import Image from 'next/image';
import { useState } from 'react';
import { programThumbnailPaths } from '@/lib/admin/academic/program-options';
import { useAdminData, useAdminMutation } from '../client';
import { AdminDialog, Pager, State } from '../Primitives';
import { Field } from '../academic/forms';
import type { Courses } from '../academic/types';

type SelectedCourse = { ref: string; title: string; published: boolean };

export function CreateProgramWizard({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (ref: string) => void;
}) {
  const [step, setStep] = useState(1),
    [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [thumbnailPath, setThumbnailPath] = useState(''),
    [search, setSearch] = useState(''),
    [query, setQuery] = useState(''),
    [page, setPage] = useState(1),
    [selectedCourses, setSelectedCourses] = useState<
      Record<string, SelectedCourse>
    >({}),
    [confirmed, setConfirmed] = useState(false),
    [validation, setValidation] = useState('');
  const candidatePath =
    step === 2
      ? `academic/courses?${new URLSearchParams({
          unassigned: 'true',
          q: query,
          page: String(page),
        })}`
      : null;
  const candidates = useAdminData<Courses>(candidatePath);
  const mutation = useAdminMutation(() => {});

  function continueFromDetails() {
    if (!title.trim()) {
      setValidation('Enter a Program name to continue.');
      return;
    }
    setValidation('');
    setStep(2);
  }

  function toggleCourse(course: Courses['rows'][number], checked: boolean) {
    setSelectedCourses((current) => {
      const next = { ...current };
      if (checked)
        next[course.ref] = {
          ref: course.ref,
          title: course.title,
          published: course.published,
        };
      else delete next[course.ref];
      return next;
    });
  }

  async function createProgram() {
    if (!confirmed) {
      setValidation('Confirm the details before creating this Program.');
      return;
    }
    setValidation('');
    const result = await mutation.save('academic/programs', {
      title: title.trim(),
      description: description.trim() || null,
      thumbnailPath: thumbnailPath || null,
      courseRefs: Object.keys(selectedCourses),
    });
    if (result?.ref) onCreated(result.ref);
  }

  return (
    <AdminDialog title="Create Program" onClose={onClose}>
      <div className="program-wizard">
        <ol
          className="program-wizard-steps"
          aria-label="Program creation steps"
        >
          {['Program Details', 'Add Courses', 'Review & Create'].map(
            (label, index) => (
              <li
                key={label}
                aria-current={step === index + 1 ? 'step' : undefined}
                className={step >= index + 1 ? 'is-current' : ''}
              >
                <span>{index + 1}</span>
                <strong>{label}</strong>
              </li>
            ),
          )}
        </ol>

        {step === 1 && (
          <section aria-labelledby="program-details-title">
            <div className="program-wizard-intro">
              <span className="program-wizard-kicker">STEP 1 OF 3</span>
              <h3 id="program-details-title">Program Details</h3>
              <p>Set up the learning pathway. You can start with no Courses.</p>
            </div>
            <div className="admin-form">
              <Field label="Program name">
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                  maxLength={160}
                  autoComplete="off"
                  placeholder="For example, AI for YoungMinds"
                />
              </Field>
              <Field label="Description (optional)">
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={2000}
                  rows={4}
                  placeholder="A short overview of this learning pathway"
                />
              </Field>
              <Field label="Thumbnail (optional)">
                <select
                  value={thumbnailPath}
                  onChange={(event) => setThumbnailPath(event.target.value)}
                >
                  <option value="">No thumbnail</option>
                  {programThumbnailPaths.map((path) => (
                    <option key={path} value={path}>
                      {path.split('/').at(-1)?.replace('.webp', '')}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {validation && (
              <p role="alert" className="program-wizard-alert">
                {validation}
              </p>
            )}
            <div className="program-wizard-actions">
              <button
                className="admin-button secondary"
                type="button"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                className="admin-button"
                type="button"
                onClick={continueFromDetails}
              >
                Continue to Courses <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="program-courses-title">
            <div className="program-wizard-intro">
              <span className="program-wizard-kicker">STEP 2 OF 3</span>
              <h3 id="program-courses-title">Add Courses</h3>
              <p>
                Choose unassigned Courses to include. Existing Program Courses
                stay where they are and cannot be moved here.
              </p>
            </div>
            <form
              className="program-candidate-search"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(search.trim());
                setPage(1);
              }}
            >
              <Field label="Search eligible Courses">
                <input
                  value={search}
                  maxLength={100}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search Courses"
                />
              </Field>
              <button className="admin-button secondary" type="submit">
                Search
              </button>
            </form>
            <State {...candidates} />
            {candidates.data && (
              <>
                <div className="program-course-candidates">
                  {candidates.data.rows.map((course) => (
                    <label
                      className="program-course-candidate"
                      key={course.ref}
                    >
                      <input
                        type="checkbox"
                        checked={!!selectedCourses[course.ref]}
                        onChange={(event) =>
                          toggleCourse(course, event.target.checked)
                        }
                      />
                      <span>
                        <strong>{course.title}</strong>
                        <small>
                          {course.published
                            ? 'Published Course'
                            : 'Draft Course'}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
                {!candidates.data.rows.length && (
                  <p className="program-wizard-empty">
                    No unassigned Courses match. You can create this Program
                    empty and add its first Course from the Program workspace.
                  </p>
                )}
                <Pager
                  page={page}
                  total={candidates.data.total}
                  onPage={setPage}
                />
              </>
            )}
            <p className="program-wizard-note">
              {Object.keys(selectedCourses).length} Course
              {Object.keys(selectedCourses).length === 1 ? '' : 's'} selected.
              New Courses can be created from the Program workspace with the
              existing Course Builder.
            </p>
            {validation && (
              <p role="alert" className="program-wizard-alert">
                {validation}
              </p>
            )}
            <div className="program-wizard-actions">
              <button
                className="admin-button secondary"
                type="button"
                onClick={() => setStep(1)}
              >
                Back
              </button>
              <div>
                <button
                  className="admin-text-link"
                  type="button"
                  onClick={() => setStep(3)}
                >
                  Skip for now
                </button>
                <button
                  className="admin-button"
                  type="button"
                  onClick={() => setStep(3)}
                >
                  Review Program <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="program-review-title">
            <div className="program-wizard-intro">
              <span className="program-wizard-kicker">STEP 3 OF 3</span>
              <h3 id="program-review-title">Review &amp; Create</h3>
              <p>Check the Program details before saving.</p>
            </div>
            <article className="program-review-card">
              <div className="program-review-thumbnail">
                {thumbnailPath ? (
                  <Image src={thumbnailPath} alt="" fill sizes="160px" />
                ) : (
                  <span aria-hidden="true">M.</span>
                )}
              </div>
              <div>
                <h4>{title.trim() || 'Untitled Program'}</h4>
                <p>{description.trim() || 'No description added.'}</p>
                <strong>
                  {Object.keys(selectedCourses).length} selected Course
                  {Object.keys(selectedCourses).length === 1 ? '' : 's'}
                </strong>
              </div>
            </article>
            {Object.values(selectedCourses).length > 0 && (
              <ul className="program-review-courses">
                {Object.values(selectedCourses).map((course) => (
                  <li key={course.ref}>{course.title}</li>
                ))}
              </ul>
            )}
            <label className="program-confirmation">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <span>I confirm these details and selected Courses.</span>
            </label>
            {validation && (
              <p role="alert" className="program-wizard-alert">
                {validation}
              </p>
            )}
            {mutation.notice && (
              <p role="alert" className="program-wizard-alert">
                {mutation.notice}
              </p>
            )}
            <div className="program-wizard-actions">
              <button
                className="admin-button secondary"
                type="button"
                onClick={() => setStep(2)}
              >
                Back
              </button>
              <button
                className="admin-button"
                type="button"
                onClick={createProgram}
                disabled={mutation.busy}
              >
                {mutation.busy ? 'Creating…' : 'Create Program'}
              </button>
            </div>
          </section>
        )}
      </div>
    </AdminDialog>
  );
}
