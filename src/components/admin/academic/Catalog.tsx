'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { adminRequest, useAdminData } from '../client';
import { State, Table, Pager, Pill, Tabs } from '../Primitives';
import { useAdminCreateDialog } from '../useCreateDialog';
import { TitleEditor, CourseEditor, Field } from './forms';
import type { Courses, Activities, Banks, Choices } from './types';
import type { Builder } from './types';
export function AcademicWorkspace({
  initialProgram = '',
}: {
  initialProgram?: string;
}) {
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>All Courses</h1>
          <p>
            Manage the academic catalog and build the same content students
            learn from.
          </p>
        </div>
      </div>
      <p>
        <Link className="admin-text-link" href={adminHref('/admin/programs')}>
          Open guided Programs workspace →
        </Link>
      </p>
      <CourseList initialProgram={initialProgram} />
    </>
  );
}
function CourseList({ initialProgram = '' }: { initialProgram?: string }) {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [program, setProgram] = useState(initialProgram),
    [programQuery, setProgramQuery] = useState(''),
    creation = useAdminCreateDialog('course', '/admin/courses'),
    router = useRouter();
  const list = useAdminData<Courses>(
      `academic/courses?${new URLSearchParams({ page: String(page), q, status, program })}`,
    ),
    programs = useAdminData<Choices>(
      `choices/programs?q=${encodeURIComponent(programQuery)}`,
    );
  return (
    <>
      <div className="academic-toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(String(new FormData(e.currentTarget).get('q') || ''));
            setPage(1);
          }}
        >
          <Field label="Search Courses">
            <input name="q" placeholder="Search title" maxLength={100} />
          </Field>
          <Field label="Find Program">
            <input
              value={programQuery}
              maxLength={100}
              placeholder="Search Program title"
              onChange={(e) => setProgramQuery(e.target.value)}
            />
          </Field>
          <Field label="Program filter">
            <select
              value={program}
              onChange={(e) => {
                setProgram(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Programs</option>
              {program && !programs.data?.some((p) => p.ref === program) && (
                <option value={program}>Current selected Program</option>
              )}
              {programs.data?.map((p) => (
                <option key={p.ref} value={p.ref}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Publication filter">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option>DRAFT</option>
              <option>PUBLISHED</option>
            </select>
          </Field>
          <button className="admin-button secondary">Search</button>
        </form>
        <button className="admin-button" onClick={creation.show}>
          Create Course
        </button>
      </div>
      <State {...list} />
      {list.data && (
        <section className="admin-card academic-table">
          <Table
            headers={['Course', 'Program', 'Status', 'Sections', 'Enrollments']}
            caption="Academic Courses"
          >
            {list.data.rows.map((c) => (
              <tr key={c.ref}>
                <td>
                  <Link href={adminHref(`/admin/courses/${c.ref}`)}>
                    {c.title}
                  </Link>
                </td>
                <td>{c.program}</td>
                <td>
                  <Pill tone={c.published ? 'good' : 'neutral'}>
                    {c.published ? 'PUBLISHED' : 'DRAFT'}
                  </Pill>
                </td>
                <td>{c.sections}</td>
                <td>{c.enrollments}</td>
              </tr>
            ))}
          </Table>
          {!list.data.rows.length && (
            <p className="admin-empty">No Courses match these filters.</p>
          )}
          <Pager page={page} total={list.data.total} onPage={setPage} />
        </section>
      )}
      {creation.open && (
        <CourseEditor
          onClose={creation.close}
          onSaved={(ref) => router.push(adminHref(`/admin/courses/${ref}`))}
        />
      )}
    </>
  );
}
export function AcademicActivities({
  assignments = false,
}: {
  assignments?: boolean;
}) {
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>{assignments ? 'Assignments' : 'Assessments & Quizzes'}</h1>
          <p>Configure learning activities inside their Course and Section.</p>
        </div>
      </div>
      {assignments ? (
        <SessionAssignmentWorkspace />
      ) : (
        <Tabs variant="stacked" labels={['Activities', 'Question Banks']}>
          {(tab) =>
            tab === 'Activities' ? <ActivityList /> : <QuestionBankList />
          }
        </Tabs>
      )}
    </>
  );
}

function SessionAssignmentWorkspace() {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    page: number;
    error?: string;
    courses: Builder[];
    total: number;
  }>({ loading: true, page: 0, courses: [], total: 0 });

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const catalog = await adminRequest<Courses>(
          `academic/courses?page=${page}`,
          undefined,
          controller.signal,
        );
        const courses = await Promise.all(
          catalog.rows.map((row) =>
            adminRequest<Builder>(
              `academic/courses/${encodeURIComponent(row.ref)}`,
              undefined,
              controller.signal,
            ),
          ),
        );
        if (!controller.signal.aborted)
          setState({ loading: false, page, courses, total: catalog.total });
      } catch (error) {
        if (!controller.signal.aborted)
          setState({
            loading: false,
            page,
            courses: [],
            total: 0,
            error:
              error instanceof Error
                ? error.message
                : 'Unable to load curriculum Sessions.',
          });
      }
    })();
    return () => controller.abort();
  }, [page, refresh]);

  const reload = () => setRefresh((current) => current + 1);
  const sessions = state.courses.flatMap((course) =>
    course.sections.map((section) => ({ course, section })),
  );
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h2>Session assignments</h2>
          <p>Manage curriculum quizzes from the Session they belong to.</p>
        </div>
        <Link
          className="admin-button secondary"
          href={adminHref('/admin/submissions')}
        >
          Assignment reviews
        </Link>
      </div>
      <State
        loading={state.loading || state.page !== page}
        error={state.page === page ? state.error : undefined}
        reload={reload}
      />
      {!state.loading && state.page === page && !state.error && (
        <>
          {sessions.length ? (
            <div className="learning-context-list">
              {state.courses.map((course) =>
                course.sections.map((section, index) => {
                  const quizzes = section.items.filter(
                    (item) => item.type === 'QUIZ',
                  );
                  const quiz = quizzes[0];
                  const sessionUrl = `${adminHref(`/admin/courses/${course.ref}`)}?${new URLSearchParams({ session: section.ref, sessionTab: 'Teaching Content', ...(quiz ? { section: section.ref, item: quiz.ref } : {}) })}`;
                  return (
                    <section
                      className="admin-card learning-context-panel"
                      key={`${course.ref}:${section.ref}`}
                    >
                      <div className="learning-context-heading">
                        <div>
                          <p className="academic-eyebrow">
                            {course.programTitle || 'Independent Course'} ·{' '}
                            {course.title}
                          </p>
                          <h3>
                            Session {index + 1}: {section.title}
                          </h3>
                          <div className="learning-context-meta">
                            <Pill>
                              {section.published
                                ? 'SESSION PUBLISHED'
                                : 'SESSION DRAFT'}
                            </Pill>
                            <Pill tone={quiz?.published ? 'good' : 'neutral'}>
                              {quiz
                                ? quiz.published
                                  ? 'QUIZ PUBLISHED'
                                  : 'QUIZ DRAFT'
                                : 'NEEDS ASSIGNMENT'}
                            </Pill>
                          </div>
                        </div>
                        <Link
                          className="admin-button secondary"
                          href={sessionUrl}
                        >
                          {quiz ? 'Edit Assignment' : 'Create Assignment'}
                        </Link>
                      </div>
                      {quiz && <p>{quiz.title} · student quiz activity</p>}
                      {section.items.some(
                        (item) => item.type === 'ASSIGNMENT',
                      ) && (
                        <p className="admin-muted">
                          This Session also has a separate written/file
                          submission activity. It is not treated as a quiz.
                        </p>
                      )}
                    </section>
                  );
                }),
              )}
            </div>
          ) : (
            <section className="admin-card admin-empty">
              <h3>No curriculum Sessions yet</h3>
              <p>
                Create curriculum Sessions in Courses before adding Session
                quizzes.
              </p>
              <Link
                className="admin-button secondary"
                href={adminHref('/admin/courses')}
              >
                Browse Courses
              </Link>
            </section>
          )}
          <Pager page={page} total={state.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

function ActivityList({ assignments = false }: { assignments?: boolean }) {
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [type, setType] = useState(assignments ? 'ASSIGNMENT' : 'QUIZ');
  const list = useAdminData<Activities>(
    `academic/activities?${new URLSearchParams({ q, page: String(page), type })}`,
  );
  return (
    <>
      <div className="academic-toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(String(new FormData(e.currentTarget).get('q') || ''));
            setPage(1);
          }}
        >
          <Field label="Search activities">
            <input name="q" maxLength={100} />
          </Field>
          {!assignments && (
            <Field label="Activity kind">
              <select
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  setPage(1);
                }}
              >
                <option>QUIZ</option>
                <option>ASSESSMENT</option>
              </select>
            </Field>
          )}
          <button className="admin-button secondary">Search</button>
        </form>
      </div>
      <State {...list} />
      {list.data && (
        <section className="admin-card academic-table">
          <Table
            headers={['Activity', 'Kind', 'Course', 'Status', 'Authoring']}
            caption="Academic activities"
          >
            {list.data.rows.map((i) => (
              <tr key={i.ref}>
                <td>{i.title}</td>
                <td>{i.type}</td>
                <td>{i.course}</td>
                <td>
                  <Pill>{i.published ? 'PUBLISHED' : 'DRAFT'}</Pill>
                </td>
                <td>
                  <Link
                    href={`${adminHref(`/admin/courses/${i.courseRef}`)}?section=${i.sectionRef}&item=${i.ref}`}
                  >
                    Edit configuration
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
          {!list.data.rows.length && (
            <p className="admin-empty">
              No matching activities. Add one from a Course Builder.
            </p>
          )}
          <Pager page={page} total={list.data.total} onPage={setPage} />
        </section>
      )}
    </>
  );
}
export function QuestionBankList() {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    [editor, setEditor] = useState<
      { ref: string; title: string } | 'new' | null
    >(null),
    router = useRouter();
  const list = useAdminData<Banks>(
    `academic/banks?${new URLSearchParams({ page: String(page), q })}`,
  );
  return (
    <>
      <div className="academic-toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(String(new FormData(e.currentTarget).get('q') || ''));
            setPage(1);
          }}
        >
          <Field label="Search Question Banks">
            <input name="q" maxLength={100} />
          </Field>
          <button className="admin-button secondary">Search</button>
        </form>
        <button className="admin-button" onClick={() => setEditor('new')}>
          Create Question Bank
        </button>
      </div>
      <State {...list} />
      {list.data && (
        <section className="admin-card academic-table">
          <Table
            headers={['Question Bank', 'Questions', 'Actions']}
            caption="Question Banks"
          >
            {list.data.rows.map((b) => (
              <tr key={b.ref}>
                <td>
                  <Link href={adminHref(`/admin/question-banks/${b.ref}`)}>
                    {b.title}
                  </Link>
                </td>
                <td>{b.questions}</td>
                <td>
                  <button
                    className="admin-button secondary"
                    onClick={() => setEditor(b)}
                  >
                    Rename bank
                  </button>
                </td>
              </tr>
            ))}
          </Table>
          {!list.data.rows.length && (
            <p className="admin-empty">No Question Banks yet.</p>
          )}
          <Pager page={page} total={list.data.total} onPage={setPage} />
        </section>
      )}
      {editor && (
        <TitleEditor
          kind="banks"
          initial={editor === 'new' ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={(ref) => {
            list.reload();
            if (editor === 'new')
              router.push(adminHref(`/admin/question-banks/${ref}`));
          }}
        />
      )}
    </>
  );
}
