'use client';
import Link from 'next/link';
import { SessionBuilder } from '../programs/SessionBuilder';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminData, useAdminMutation } from '../client';
import { useAdminAccess } from '../AdminShell';
import {
  CourseContext,
  courseSections,
  type CourseSection,
} from './CourseContext';
import { State, Pill } from '../Primitives';
import { CourseEditor, StructureEditor, Notice } from './forms';
import { ItemEditor } from './ItemEditor';
import type { Builder } from './types';
import { curriculumGuide } from '@/lib/admin/curriculum-guide';
export function CourseBuilder({ courseRef }: { courseRef: string }) {
  const search = useSearchParams(),
    router = useRouter(),
    { permissions } = useAdminAccess(),
    workspace = useAdminData<Builder>(`academic/courses/${courseRef}`),
    mutation = useAdminMutation(workspace.reload);
  const [courseEditor, setCourseEditor] = useState(false),
    [expandedSessions, setExpandedSessions] = useState<string[]>([]),
    [structure, setStructure] = useState<{
      kind: 'section' | 'item';
      section?: Builder['sections'][number];
    } | null>(null);
  const c = workspace.data,
    path = `academic/courses/${courseRef}`,
    certificates = permissions.includes('CERTIFICATES_MANAGE'),
    item =
      search.get('item') && search.get('section')
        ? { section: search.get('section')!, ref: search.get('item')! }
        : null;
  function setItem(nextItem: { section: string; ref: string } | null) {
    const next = new URLSearchParams(search.toString());
    if (nextItem) {
      next.set('section', nextItem.section);
      next.set('item', nextItem.ref);
    } else {
      next.delete('section');
      next.delete('item');
    }
    router.push(`${adminHref(`/admin/courses/${courseRef}`)}?${next}`, {
      scroll: false,
    });
  }
  function focusSection(section: CourseSection) {
    const id =
      section === 'curriculum' ? 'course-curriculum' : `course-${section}`;
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const selectedSession = c?.sections.find(
    (section) => section.ref === search.get('session'),
  );
  function sessionWorkspace(ref: string | null, schedule = false) {
    const next = new URLSearchParams(search.toString());
    next.delete('occurrence');
    if (ref) {
      next.set('session', ref);
      if (schedule) next.set('sessionTab', 'Batch Scheduling');
      else next.delete('sessionTab');
    } else {
      next.delete('session');
      next.delete('sessionTab');
    }
    router.push(`${adminHref(`/admin/courses/${courseRef}`)}?${next}`, {
      scroll: false,
    });
  }
  async function publishCourse() {
    if (!c) return;
    const {
      title,
      description,
      programRef,
      thumbnailPath,
      thumbnailAlt,
      publicPath,
      academicCompletionEnabled,
      certificateEnabled,
      requiredAttendancePercent,
    } = c;
    await mutation.save(path, {
      title,
      description,
      programId: programRef,
      thumbnailPath,
      thumbnailAlt,
      publicPath,
      published: !c.published,
      academicCompletionEnabled,
      certificateEnabled,
      requiredAttendancePercent,
    });
  }
  return (
    <>
      <Link className="admin-back" href={adminHref('/admin/programs')}>
        ← Programs
      </Link>
      <State {...workspace} />
      {c && (
        <>
          <div className="admin-page-heading">
            <div>
              <span className="academic-eyebrow">
                {c.programTitle || 'Independent Course'} / Course workspace
              </span>
              <h1>{c.title}</h1>
              <p>
                {c.sections.length} curriculum sessions ·{' '}
                <Pill tone={c.published ? 'good' : 'neutral'}>
                  {c.published ? 'PUBLISHED' : 'DRAFT'}
                </Pill>
              </p>
            </div>
            <div className="academic-actions">
              <button
                className="admin-button secondary"
                onClick={() => setCourseEditor(true)}
              >
                Course metadata
              </button>
              <button
                className="admin-button"
                disabled={mutation.busy}
                onClick={publishCourse}
              >
                {c.published ? 'Unpublish Course' : 'Publish Course'}
              </button>
            </div>
          </div>
          <Notice message={mutation.notice} />
          <section
            className="admin-card programs-readiness"
            aria-label="Curriculum guidance"
          >
            <h2>Next: {curriculumGuide(c).next}</h2>
            <p>
              {curriculumGuide(c).sessions} curriculum sessions ·{' '}
              {curriculumGuide(c).published} published ·{' '}
              {curriculumGuide(c).drafts} drafts · {curriculumGuide(c).items}{' '}
              content items
            </p>
            <p className="admin-muted">
              Publish configured content, then its session, then the Course.
              Draft content stays hidden. The server checks content validity on
              publication; these counts are guidance, not approval.
            </p>
          </section>
          <div className="course-workspace-sections">
            <CourseContext
              course={c}
              section="overview"
              onOpenItem={setItem}
              onSectionChange={focusSection}
            />
            <section id="course-curriculum" className="course-curriculum-stack">
              <>
                <div className="academic-builder-note">
                  Organise your curriculum into sessions, then add lessons,
                  activities and resources. Curriculum sessions use existing
                  Sections; they do not schedule a live class. Live Session
                  content can have separate Batch occurrences in the existing
                  delivery tools. Unpublished parents hide descendants. Learning
                  history is retained.
                </div>
                <div
                  className="academic-builder"
                  role="region"
                  aria-label="Course curriculum"
                >
                  {c.sections.map((s, n) => (
                    <section
                      className="admin-card academic-section"
                      key={s.ref}
                    >
                      <header>
                        <div>
                          <span className="academic-eyebrow">
                            Session {n + 1}
                          </span>
                          <h2>{s.title}</h2>
                          {s.description && <p>{s.description}</p>}
                          <Pill>{s.published ? 'PUBLISHED' : 'DRAFT'}</Pill>
                        </div>
                        <div className="academic-actions">
                          <Link
                            className="admin-button secondary"
                            href={adminHref(
                              `/admin/courses/${courseRef}/sessions/${s.ref}`,
                            )}
                          >
                            Open Session management
                          </Link>
                          <button
                            className="admin-button secondary"
                            onClick={() => sessionWorkspace(s.ref, true)}
                          >
                            Open Batch scheduling tools
                          </button>
                          <button
                            className="admin-button secondary"
                            aria-expanded={expandedSessions.includes(s.ref)}
                            aria-controls={`curriculum-${s.ref}`}
                            onClick={() =>
                              setExpandedSessions((current) =>
                                current.includes(s.ref)
                                  ? current.filter((ref) => ref !== s.ref)
                                  : [...current, s.ref],
                              )
                            }
                          >
                            {expandedSessions.includes(s.ref)
                              ? 'Collapse Session'
                              : 'Expand Session'}
                          </button>
                          <button
                            className="admin-button secondary"
                            disabled={mutation.busy || n === 0}
                            aria-label={`Move section ${s.title} up`}
                            onClick={() =>
                              mutation.save(`${path}/sections/${s.ref}/order`, {
                                direction: 'UP',
                              })
                            }
                          >
                            ↑
                          </button>
                          <button
                            className="admin-button secondary"
                            disabled={
                              mutation.busy || n === c.sections.length - 1
                            }
                            aria-label={`Move section ${s.title} down`}
                            onClick={() =>
                              mutation.save(`${path}/sections/${s.ref}/order`, {
                                direction: 'DOWN',
                              })
                            }
                          >
                            ↓
                          </button>
                          <button
                            className="admin-button secondary"
                            onClick={() =>
                              setStructure({ kind: 'section', section: s })
                            }
                          >
                            Edit session
                          </button>
                          <button
                            className="admin-button secondary"
                            disabled={mutation.busy}
                            onClick={() =>
                              mutation.save(`${path}/sections/${s.ref}`, {
                                title: s.title,
                                description: s.description,
                                published: !s.published,
                              })
                            }
                          >
                            {s.published
                              ? 'Unpublish session'
                              : 'Publish session'}
                          </button>
                          <button
                            className="admin-button secondary"
                            disabled={
                              mutation.busy || s.published || s.items.length > 0
                            }
                            onClick={() => {
                              if (confirm('Delete this empty draft session?'))
                                void mutation.save(
                                  `${path}/sections/${s.ref}/delete`,
                                  { confirm: true },
                                );
                            }}
                          >
                            Delete empty session
                          </button>
                        </div>
                      </header>
                      {expandedSessions.includes(s.ref) && (
                        <div id={`curriculum-${s.ref}`}>
                          <ol className="academic-item-list">
                            {s.items.map((i, m) => (
                              <li key={i.ref}>
                                <span className="academic-item-number">
                                  {m + 1}
                                </span>
                                <div className="academic-item-main">
                                  <button
                                    className="academic-text-button"
                                    onClick={() =>
                                      setItem({ section: s.ref, ref: i.ref })
                                    }
                                  >
                                    {i.title}
                                  </button>
                                  <div className="academic-item-tags">
                                    <Pill>{i.type}</Pill>
                                    <span>
                                      {i.required ? 'Required' : 'Optional'}
                                    </span>
                                    <span>
                                      {i.published ? 'PUBLISHED' : 'DRAFT'}
                                    </span>
                                    {i.format && <span>{i.format}</span>}
                                    {i.type === 'LIVE_SESSION' && (
                                      <span>
                                        {i.occurrences} Batch occurrences
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="academic-actions">
                                  <button
                                    className="admin-button secondary"
                                    disabled={mutation.busy || m === 0}
                                    aria-label={`Move item ${i.title} up`}
                                    onClick={() =>
                                      mutation.save(
                                        `${path}/sections/${s.ref}/items/${i.ref}/order`,
                                        { direction: 'UP' },
                                      )
                                    }
                                  >
                                    ↑
                                  </button>
                                  <button
                                    className="admin-button secondary"
                                    disabled={
                                      mutation.busy || m === s.items.length - 1
                                    }
                                    aria-label={`Move item ${i.title} down`}
                                    onClick={() =>
                                      mutation.save(
                                        `${path}/sections/${s.ref}/items/${i.ref}/order`,
                                        { direction: 'DOWN' },
                                      )
                                    }
                                  >
                                    ↓
                                  </button>
                                  <button
                                    className="admin-button secondary"
                                    onClick={() =>
                                      setItem({ section: s.ref, ref: i.ref })
                                    }
                                  >
                                    Edit item
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ol>
                          {!s.items.length && (
                            <p className="admin-empty">
                              No content yet. Add and configure the first lesson
                              or activity.
                            </p>
                          )}
                          <button
                            className="admin-button secondary"
                            onClick={() =>
                              setStructure({ kind: 'item', section: s })
                            }
                          >
                            Add lesson, PDF or activity
                          </button>
                        </div>
                      )}
                    </section>
                  ))}
                </div>
                {!c.sections.length && (
                  <section className="admin-card">
                    <p>
                      No curriculum sessions yet. Start your first session
                      below.
                    </p>
                  </section>
                )}
                <button
                  className="admin-button academic-add-section"
                  onClick={() => setStructure({ kind: 'section' })}
                >
                  Add session
                </button>
              </>
            </section>
            {courseSections
              .filter(
                ({ key }) =>
                  !['overview', 'curriculum'].includes(key) &&
                  (key !== 'certificates' || certificates) &&
                  (key !== 'marketplace' ||
                    permissions.includes('MARKETPLACE_MANAGE')),
              )
              .map(({ key }) => (
                <div
                  id={`course-${key}`}
                  key={key}
                  className="course-context-stack"
                >
                  <CourseContext
                    course={c}
                    section={key}
                    onOpenItem={setItem}
                    onSectionChange={focusSection}
                  />
                </div>
              ))}
          </div>
          {courseEditor && (
            <CourseEditor
              initial={c}
              onClose={() => setCourseEditor(false)}
              onSaved={workspace.reload}
            />
          )}
          {structure && (
            <StructureEditor
              kind={structure.kind}
              sessionLabels
              courseRef={courseRef}
              sectionRef={structure.section?.ref}
              initial={
                structure.kind === 'section' ? structure.section : undefined
              }
              onClose={() => setStructure(null)}
              onSaved={workspace.reload}
            />
          )}
        </>
      )}
      {item && (
        <ItemEditor
          courseRef={courseRef}
          sectionRef={item.section}
          itemRef={item.ref}
          onClose={() => setItem(null)}
          onSaved={workspace.reload}
        />
      )}
      {selectedSession && !item && !structure && !courseEditor && (
        <SessionBuilder
          key={`${selectedSession.ref}:${search.get('occurrence') || ''}`}
          courseRef={courseRef}
          section={selectedSession}
          initialTab={search.get('sessionTab') || undefined}
          initialBatch={search.get('batch') || undefined}
          initialSchedule={search.get('occurrence') || undefined}
          initialTimezone={search.get('batchTimezone') || undefined}
          onTabChange={(tab) => {
            const next = new URLSearchParams(search.toString());
            next.set('sessionTab', tab);
            router.replace(
              `${adminHref(`/admin/courses/${courseRef}`)}?${next}`,
              { scroll: false },
            );
          }}
          onClose={() => sessionWorkspace(null)}
          onSaved={workspace.reload}
          onItem={setItem}
          onContent={() =>
            setStructure({ kind: 'item', section: selectedSession })
          }
        />
      )}
    </>
  );
}
