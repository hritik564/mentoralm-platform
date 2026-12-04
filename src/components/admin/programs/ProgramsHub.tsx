'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminAccess } from '../AdminShell';
import { useAdminData } from '../client';
import { State, Pill, Pager } from '../Primitives';
import { TitleEditor, CourseEditor } from '../academic/forms';
import type { Programs, Courses } from '../academic/types';

export function ProgramsHub() {
  const router = useRouter();
  const { permissions } = useAdminAccess();
  const academic = permissions.includes('ACADEMICS_MANAGE');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [coursePage, setCoursePage] = useState(1);
  const [selected, setSelected] = useState<{
    ref: string;
    title: string;
  } | null>(null);
  const [editor, setEditor] = useState<
    'program' | 'edit-program' | 'course' | null
  >(null);
  const programs = useAdminData<Programs>(
    academic
      ? `academic/programs?page=${page}&q=${encodeURIComponent(query)}`
      : null,
  );
  const courses = useAdminData<Courses>(
    academic && selected
      ? `academic/courses?program=${encodeURIComponent(selected.ref)}&page=${coursePage}`
      : null,
  );
  function select(program: { ref: string; title: string }) {
    setSelected(program);
    setCoursePage(1);
  }
  return (
    <div className="programs-workspace">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">Learning / Programs</p>
          <h1>Programs</h1>
          <p>
            Organise a learning pathway. Give each Course its own curriculum,
            then deliver it to multiple Batches.
          </p>
        </div>
        {academic && (
          <button className="admin-button" onClick={() => setEditor('program')}>
            Create Program
          </button>
        )}
      </div>
      <section
        className="admin-card programs-guide"
        aria-label="Program setup guide"
      >
        <h2>Your setup journey</h2>
        <ol>
          <li>
            <strong>1. Create Program</strong>
            <span>Name the learning pathway.</span>
          </li>
          <li>
            <strong>2. Add Courses</strong>
            <span>Basic and Advanced can publish independently.</span>
          </li>
          <li>
            <strong>3. Build Curriculum</strong>
            <span>Organise sessions and configure learning content.</span>
          </li>
          <li>
            <strong>4. Create Batches</strong>
            <span>
              Open a Course’s Batches tab to create school Batches, assign
              instructors and schedule existing curriculum.
            </span>
          </li>
          <li>
            <strong>5. Configure Registration</strong>
            <span>
              Open Student Registration inside a school Batch. Invitations,
              consent and Enrollment require explicit authorized review.
            </span>
          </li>
          <li>
            <strong>6. Deliver Sessions</strong>
            <span>
              Open a Course’s session workspace to schedule Batches, configure
              private live access and preview student visibility.
            </span>
          </li>
        </ol>
      </section>
      {!academic ? (
        <section className="admin-card programs-panel">
          <h2>Academic management access required</h2>
          <p>Your permissions do not include Program or Course authoring.</p>
        </section>
      ) : (
        <>
          <div className="programs-layout">
            <section
              className="admin-card programs-panel"
              aria-label="Program directory"
            >
              <h2>Choose a Program</h2>
              <form
                className="programs-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  setQuery(search);
                  setPage(1);
                }}
              >
                <label htmlFor="program-search">Search Programs</label>
                <input
                  id="program-search"
                  value={search}
                  maxLength={100}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find a Program…"
                />
                <button className="admin-button secondary">Search</button>
              </form>
              <State {...programs} />
              {!programs.loading && !programs.error && programs.data && (
                <>
                  <div className="programs-list">
                    {programs.data.rows.map((program) => (
                      <button
                        type="button"
                        className="programs-choice"
                        key={program.ref}
                        aria-pressed={selected?.ref === program.ref}
                        onClick={() => select(program)}
                      >
                        <strong>{program.title}</strong>
                        <span>
                          {program.courses}{' '}
                          {program.courses === 1 ? 'Course' : 'Courses'}
                        </span>
                      </button>
                    ))}
                  </div>
                  {!programs.data.rows.length && (
                    <p className="admin-empty">
                      No matching Programs. Create one to begin.
                    </p>
                  )}
                  <Pager
                    page={page}
                    total={programs.data.total}
                    onPage={setPage}
                  />
                </>
              )}
            </section>
            <section
              className="admin-card programs-panel"
              aria-label="Selected Program"
            >
              {!selected ? (
                <>
                  <h2>Start with a Program</h2>
                  <p>
                    Choose a Program or create one, then add the Courses
                    students will learn.
                  </p>
                </>
              ) : (
                <>
                  <div className="admin-page-heading">
                    <div>
                      <p className="admin-eyebrow">Selected Program</p>
                      <h2>{selected.title}</h2>
                      <p>
                        Each Course owns its curriculum and publication status.
                      </p>
                    </div>
                    <div className="academic-actions">
                      <button
                        className="admin-button secondary"
                        onClick={() => setEditor('edit-program')}
                      >
                        Edit Program
                      </button>
                      <button
                        className="admin-button"
                        onClick={() => setEditor('course')}
                      >
                        Add Course
                      </button>
                    </div>
                  </div>
                  <State {...courses} />
                  {!courses.loading && !courses.error && courses.data && (
                    <>
                      <ul className="programs-courses">
                        {courses.data.rows.map((course) => (
                          <li key={course.ref}>
                            <div>
                              <h3>{course.title}</h3>
                              <Pill
                                tone={course.published ? 'good' : 'neutral'}
                              >
                                {course.published ? 'PUBLISHED' : 'DRAFT'}
                              </Pill>
                              <p className="admin-muted">
                                {course.sections} curriculum sessions ·{' '}
                                {course.enrollments} Enrollments
                              </p>
                            </div>
                            <Link
                              className="admin-button secondary"
                              href={
                                adminHref(`/admin/courses/${course.ref}`) +
                                '?tab=curriculum'
                              }
                            >
                              Build curriculum
                              <span className="sr-only">
                                {' '}
                                for {course.title}
                              </span>{' '}
                              →
                            </Link>
                          </li>
                        ))}
                      </ul>
                      {!courses.data.rows.length && (
                        <p className="admin-empty">
                          No Courses yet. Add your first Course to this Program.
                        </p>
                      )}
                      <Pager
                        page={coursePage}
                        total={courses.data.total}
                        onPage={setCoursePage}
                      />
                    </>
                  )}
                  <p className="programs-boundary">
                    Creating a Program or publishing a Course does not enroll
                    students, take payment, or grant LMS access. Program names
                    organise learning; Courses control academic publication.
                  </p>
                </>
              )}
            </section>
          </div>
          <section className="admin-card programs-panel">
            <h2>Specialist administration</h2>
            <p>
              Create school Batches and manage registration inside each Course.
              Specialist tools retain supported legacy operations.
            </p>
            <div className="academic-actions">
              <Link
                className="admin-button secondary"
                href={adminHref('/admin/courses')}
              >
                All Courses
              </Link>
              {permissions.includes('BATCHES_MANAGE') && (
                <>
                  <Link
                    className="admin-button secondary"
                    href={adminHref('/admin/batches')}
                  >
                    Existing Batches
                  </Link>
                  <Link
                    className="admin-button secondary"
                    href={adminHref('/admin/learning/classes')}
                  >
                    Existing Live Sessions
                  </Link>
                </>
              )}
              {permissions.includes('MARKETPLACE_MANAGE') && (
                <Link
                  className="admin-button secondary"
                  href={adminHref('/admin/marketplace')}
                >
                  Public catalogue
                </Link>
              )}
            </div>
          </section>
        </>
      )}
      {(editor === 'program' || (editor === 'edit-program' && selected)) && (
        <TitleEditor
          kind="programs"
          initial={editor === 'edit-program' ? selected! : undefined}
          onClose={() => setEditor(null)}
          onSaved={(ref, title) => {
            programs.reload();
            select({ ref, title: title || selected?.title || 'Program' });
          }}
        />
      )}
      {editor === 'course' && selected && (
        <CourseEditor
          key={selected.ref}
          programId={selected.ref}
          programTitle={selected.title}
          onClose={() => setEditor(null)}
          onSaved={(ref) =>
            router.push(adminHref(`/admin/courses/${ref}`) + '?tab=curriculum')
          }
        />
      )}
    </div>
  );
}
