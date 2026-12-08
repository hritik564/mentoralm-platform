'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminData } from '../client';
import { AdminIcon } from '../AdminIcon';
import { Pager, Pill, State } from '../Primitives';
import { CourseEditor } from '../academic/forms';
import type { Courses, ProgramDetail } from '../academic/types';
import { ProgramMetadataEditor } from './ProgramMetadataEditor';

export function ProgramWorkspace({
  programRef,
  openCourseEditor = false,
}: {
  programRef: string;
  openCourseEditor?: boolean;
}) {
  const router = useRouter(),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState(false),
    [addingCourse, setAddingCourse] = useState(openCourseEditor);
  const program = useAdminData<ProgramDetail>(
    `academic/programs/${programRef}`,
  );
  const courses = useAdminData<Courses>(
    `academic/courses?${new URLSearchParams({
      program: programRef,
      page: String(page),
    })}`,
  );

  return (
    <div className="program-workspace">
      <Link
        className="admin-text-link program-back-link"
        href={adminHref('/admin/programs')}
      >
        ← All Programs
      </Link>
      <State {...program} />
      {program.data && (
        <>
          <section className="program-workspace-hero">
            <div className="program-workspace-art">
              {program.data.thumbnailPath ? (
                <Image
                  src={program.data.thumbnailPath}
                  alt=""
                  fill
                  sizes="240px"
                />
              ) : (
                <div className="program-card-placeholder" aria-hidden="true">
                  <span className="program-card-orbit program-card-orbit-one" />
                  <span className="program-card-orbit program-card-orbit-two" />
                  <span className="program-card-mark">M.</span>
                  <span className="program-card-spark">✦</span>
                </div>
              )}
            </div>
            <div className="program-workspace-overview">
              <p className="admin-eyebrow">Program workspace</p>
              <h1>{program.data.title}</h1>
              <p>{program.data.description || 'No description added.'}</p>
              <div className="program-workspace-facts">
                <span>
                  <strong>{program.data.courses}</strong>
                  {program.data.courses === 1 ? 'Course' : 'Courses'}
                </span>
                <span>
                  Each Course has an independent curriculum and publication
                  status
                </span>
              </div>
            </div>
            <button
              className="admin-button secondary"
              type="button"
              onClick={() => setEditing(true)}
            >
              Edit Program
            </button>
          </section>

          <section
            className="program-workspace-courses"
            aria-labelledby="program-courses-heading"
          >
            <header className="admin-card-heading">
              <div>
                <p className="admin-eyebrow">Learning pathway</p>
                <h2 id="program-courses-heading">Courses</h2>
                <p>Build and publish each Course independently.</p>
              </div>
              <button
                className="admin-button"
                type="button"
                onClick={() => setAddingCourse(true)}
              >
                <AdminIcon name="plus" />{' '}
                {program.data.courses ? 'Add Course' : 'Add First Course'}
              </button>
            </header>
            <State {...courses} />
            {courses.data && (
              <>
                {courses.data.rows.length ? (
                  <div className="program-workspace-course-grid">
                    {courses.data.rows.map((course) => (
                      <article
                        className="program-workspace-course"
                        key={course.ref}
                      >
                        <div className="program-course-icon">
                          <AdminIcon name="courses" />
                        </div>
                        <div className="program-workspace-course-copy">
                          <h3>{course.title}</h3>
                          <Pill tone={course.published ? 'good' : 'neutral'}>
                            {course.published ? 'Published' : 'Draft'}
                          </Pill>
                          <p>
                            {course.sections} curriculum sessions ·{' '}
                            {course.enrollments} enrollments
                          </p>
                        </div>
                        <Link
                          className="admin-button secondary"
                          href={
                            adminHref(`/admin/courses/${course.ref}`) +
                            '?tab=curriculum'
                          }
                        >
                          Build curriculum <span aria-hidden="true">→</span>
                        </Link>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="program-no-courses">
                    <span aria-hidden="true">
                      <AdminIcon name="courses" />
                    </span>
                    <h3>This Program is ready for its first Course</h3>
                    <p>
                      Courses bring their own sessions, curriculum, and
                      publication status.
                    </p>
                    <button
                      className="admin-button"
                      type="button"
                      onClick={() => setAddingCourse(true)}
                    >
                      <AdminIcon name="plus" /> Add First Course
                    </button>
                  </div>
                )}
                {courses.data.total > 20 && (
                  <Pager
                    page={page}
                    total={courses.data.total}
                    onPage={setPage}
                  />
                )}
              </>
            )}
          </section>
          <p className="programs-boundary">
            Courses in this Program are not automatically published or enrolled.
            Student access continues to follow existing LMS authorization.
          </p>
        </>
      )}

      {editing && program.data && (
        <ProgramMetadataEditor
          program={program.data}
          onClose={() => setEditing(false)}
          onSaved={program.reload}
        />
      )}
      {addingCourse && program.data && (
        <CourseEditor
          programId={programRef}
          programTitle={program.data.title}
          onClose={() => setAddingCourse(false)}
          onSaved={(ref) =>
            router.push(adminHref(`/admin/courses/${ref}`) + '?tab=curriculum')
          }
        />
      )}
    </div>
  );
}
