'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminDialog } from '../Primitives';
import { adminUpload, useAdminData, useAdminMutation } from '../client';
import { adminHref } from '@/lib/platform/domains';
import { Field, Notice } from './forms';
import type { Choices } from './types';

type DraftSession = {
  key: string;
  title: string;
  description: string;
  files: File[];
};
type CreatedCourse = {
  ref: string;
  sessions: { ref: string; pdfs: { ref: string; fileName: string }[] }[];
};
type UploadPolicy = { enabled: boolean };
const images = [
  'campus',
  'learner',
  'collaboration',
  'entrepreneurship',
  'counsellor',
];
const limit = 25 * 1024 * 1024;

export function CourseWizard({
  programId,
  programTitle,
  onClose,
  onSaved,
}: {
  programId?: string;
  programTitle?: string;
  onClose: () => void;
  onSaved: (ref: string) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [thumbnailPath, setThumbnailPath] = useState('/images/campus.webp');
  const [program, setProgram] = useState(programId || '');
  const [programQuery, setProgramQuery] = useState('');
  const [sessions, setSessions] = useState<DraftSession[]>([]);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [created, setCreated] = useState<CreatedCourse | null>(null);
  const [uploading, setUploading] = useState(false);
  const choices = useAdminData<Choices>(
    `choices/programs?q=${encodeURIComponent(programQuery)}`,
  );
  const uploadPolicy = useAdminData<UploadPolicy>('academic/uploads');
  const mutation = useAdminMutation(() => {});
  const totalFiles = useMemo(
    () => sessions.reduce((sum, session) => sum + session.files.length, 0),
    [sessions],
  );

  function updateSession(key: string, patch: Partial<DraftSession>) {
    setSessions((current) =>
      current.map((session) =>
        session.key === key ? { ...session, ...patch } : session,
      ),
    );
  }
  function addSession() {
    setSessions((current) => [
      ...current,
      { key: crypto.randomUUID(), title: '', description: '', files: [] },
    ]);
  }
  function addFiles(key: string, incoming: FileList | null) {
    if (!incoming) return;
    const files = Array.from(incoming);
    const invalid = files.find(
      (file) =>
        file.type !== 'application/pdf' ||
        file.size <= 0 ||
        file.size > limit ||
        file.name.length > 120 ||
        /[\\/]/.test(file.name),
    );
    if (invalid) {
      setError(
        'Choose PDF files up to 25 MiB each. Filenames must not contain path characters.',
      );
      return;
    }
    const session = sessions.find((entry) => entry.key === key);
    if (!session || session.files.length + files.length > 10) {
      setError('Each curriculum Session can have up to 10 PDF files.');
      return;
    }
    setError('');
    updateSession(key, { files: [...session.files, ...files] });
  }
  function readyForStep(next: number) {
    if (next > step && step === 1 && !title.trim()) {
      setError('Enter a Course title before continuing.');
      return false;
    }
    if (
      next > step &&
      step === 2 &&
      sessions.some((session) => !session.title.trim())
    ) {
      setError(
        'Give each curriculum Session a name, or remove the unfinished row.',
      );
      return false;
    }
    setError('');
    setStep(next);
    return true;
  }
  async function uploadFiles(course: CreatedCourse) {
    const failed: string[] = [];
    for (const [sessionIndex, session] of sessions.entries()) {
      const targetSession = course.sessions[sessionIndex];
      if (!targetSession) continue;
      for (const [fileIndex, file] of session.files.entries()) {
        const target = targetSession.pdfs[fileIndex];
        if (!target) continue;
        const key = `${session.key}:${fileIndex}`;
        if (progress[key] === 100) continue;
        const body = new FormData();
        body.set('file', file, file.name);
        try {
          await adminUpload(
            `academic/courses/${course.ref}/sections/${targetSession.ref}/items/${target.ref}/media`,
            body,
            (percent) =>
              setProgress((current) => ({ ...current, [key]: percent })),
          );
          setProgress((current) => ({ ...current, [key]: 100 }));
        } catch {
          setProgress((current) => ({ ...current, [key]: 0 }));
          failed.push(file.name);
        }
      }
    }
    return failed;
  }
  async function createCourse() {
    setError('');
    let result = created;
    if (!result) {
      const response = (await mutation.save('academic/courses/wizard', {
        course: {
          title: title.trim(),
          description: description.trim(),
          programId: program || null,
          thumbnailPath,
          thumbnailAlt: 'Learning at MentoraLM',
          publicPath: '/#programs',
          published: false,
          academicCompletionEnabled: false,
          certificateEnabled: false,
          requiredAttendancePercent: null,
        },
        sessions: sessions.map((session) => ({
          title: session.title.trim(),
          description: session.description.trim() || null,
          pdfs: session.files.map((file) => file.name),
        })),
      })) as CreatedCourse | null;
      if (!response?.ref) return;
      result = response;
      setCreated(result);
    }
    setUploading(true);
    let failed: string[];
    try {
      failed = await uploadFiles(result);
    } finally {
      setUploading(false);
    }
    if (failed.length) {
      setError(
        `The Course draft was saved, but ${failed.length} PDF upload${failed.length === 1 ? '' : 's'} need retry. Retry before leaving this step.`,
      );
      return;
    }
    onSaved(result.ref);
    onClose();
    router.push(adminHref(`/admin/courses/${result.ref}?tab=curriculum`));
  }

  return (
    <AdminDialog title="Create Course" onClose={onClose}>
      <div className="course-wizard" aria-label="Three-step Course creation">
        <ol className="course-wizard-steps" aria-label="Course setup steps">
          {['Course details', 'Curriculum Sessions', 'Review & create'].map(
            (label, index) => (
              <li
                key={label}
                aria-current={step === index + 1 ? 'step' : undefined}
              >
                <span>{index + 1}</span>
                {label}
              </li>
            ),
          )}
        </ol>
        {error && <Notice message={error} />}
        {step === 1 && (
          <div className="admin-form">
            <Field label="Course title">
              <input
                autoFocus
                required
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <Field label="Description (optional)">
              <textarea
                maxLength={4000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
            {programId ? (
              <p className="admin-muted">
                Program: <strong>{programTitle || 'Selected Program'}</strong>.
                Course publication remains independent.
              </p>
            ) : (
              <>
                <Field label="Find Program">
                  <input
                    maxLength={100}
                    value={programQuery}
                    placeholder="Search Program title"
                    onChange={(event) => setProgramQuery(event.target.value)}
                  />
                </Field>
                <Field label="Program (optional)">
                  <select
                    value={program}
                    onChange={(event) => setProgram(event.target.value)}
                  >
                    <option value="">Independent Course</option>
                    {choices.data?.map((choice) => (
                      <option key={choice.ref} value={choice.ref}>
                        {choice.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Course image">
              <select
                value={thumbnailPath}
                onChange={(event) => setThumbnailPath(event.target.value)}
              >
                {images.map((image) => (
                  <option key={image} value={`/images/${image}.webp`}>
                    {image}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {step === 2 && (
          <div className="course-wizard-curriculum">
            <p className="admin-muted">
              Sessions are ordered curriculum sections. Dates and live-class
              links are managed separately for each Batch.
            </p>
            {!sessions.length && (
              <p className="admin-empty">
                No Sessions added. A Course can be saved with an empty
                curriculum.
              </p>
            )}
            {sessions.map((session, index) => (
              <section className="course-wizard-session" key={session.key}>
                <div className="course-wizard-session-heading">
                  <h3>Session {index + 1}</h3>
                  <button
                    type="button"
                    className="admin-button secondary"
                    onClick={() =>
                      setSessions((current) =>
                        current.filter((item) => item.key !== session.key),
                      )
                    }
                  >
                    Remove Session
                  </button>
                </div>
                <Field label="Session name">
                  <input
                    required
                    maxLength={160}
                    value={session.title}
                    onChange={(event) =>
                      updateSession(session.key, { title: event.target.value })
                    }
                  />
                </Field>
                <Field label="Description (optional)">
                  <textarea
                    maxLength={2000}
                    value={session.description}
                    onChange={(event) =>
                      updateSession(session.key, {
                        description: event.target.value,
                      })
                    }
                  />
                </Field>
                <Field label="Shared PDFs (optional)">
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    disabled={!uploadPolicy.data?.enabled}
                    onChange={(event) =>
                      addFiles(session.key, event.target.files)
                    }
                  />
                </Field>
                {!uploadPolicy.data?.enabled && (
                  <p className="admin-muted">
                    Private uploads are disabled in this environment. You can
                    still create and publish text curriculum without a PDF.
                  </p>
                )}
                {session.files.map((file, fileIndex) => (
                  <div
                    className="course-wizard-file"
                    key={`${file.name}:${fileIndex}`}
                  >
                    <span>
                      {file.name}{' '}
                      <small>{(file.size / 1024 / 1024).toFixed(1)} MiB</small>
                    </span>
                    <button
                      type="button"
                      className="admin-text-link"
                      onClick={() =>
                        updateSession(session.key, {
                          files: session.files.filter(
                            (_, at) => at !== fileIndex,
                          ),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </section>
            ))}
            <button
              type="button"
              className="admin-button secondary"
              disabled={sessions.length >= 50}
              onClick={addSession}
            >
              Add curriculum Session
            </button>
          </div>
        )}
        {step === 3 && (
          <div className="course-wizard-review">
            <h2>{title}</h2>
            <p>{description || 'No Course description provided.'}</p>
            <dl>
              <div>
                <dt>Program</dt>
                <dd>
                  {programTitle ||
                    choices.data?.find((choice) => choice.ref === program)
                      ?.label ||
                    (program ? 'Selected Program' : 'Independent Course')}
                </dd>
              </div>
              <div>
                <dt>Publication</dt>
                <dd>Draft — publish separately after review</dd>
              </div>
              <div>
                <dt>Curriculum Sessions</dt>
                <dd>{sessions.length}</dd>
              </div>
              <div>
                <dt>Shared PDFs</dt>
                <dd>{totalFiles}</dd>
              </div>
            </dl>
            {sessions.map((session, index) => (
              <section key={session.key}>
                <h3>
                  {index + 1}. {session.title}
                </h3>
                <p>{session.description || 'No description'}</p>
                {session.files.map((file) => (
                  <p
                    className="admin-muted"
                    key={`${session.key}:${file.name}`}
                  >
                    PDF · {file.name}
                  </p>
                ))}
              </section>
            ))}
            <p className="admin-muted">
              Creating the Course does not publish content, schedule classes or
              create student enrollments.
            </p>
          </div>
        )}
        {Object.entries(progress)
          .filter(([, value]) => value < 100)
          .map(([key, value]) => (
            <p className="admin-muted" key={key}>
              Uploading PDF: {value}%
            </p>
          ))}
        <div className="academic-actions course-wizard-actions">
          {step > 1 && !created && (
            <button
              type="button"
              className="admin-button secondary"
              onClick={() => readyForStep(step - 1)}
            >
              Back
            </button>
          )}
          {step < 3 && (
            <button
              type="button"
              className="admin-button"
              onClick={() => readyForStep(step + 1)}
            >
              Continue
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              className="admin-button"
              disabled={mutation.busy || uploading}
              onClick={() => void createCourse()}
            >
              {mutation.busy
                ? 'Saving…'
                : uploading
                  ? 'Uploading PDFs…'
                  : created
                    ? 'Retry PDF uploads'
                    : 'Create Draft Course'}
            </button>
          )}
        </div>
      </div>
    </AdminDialog>
  );
}
