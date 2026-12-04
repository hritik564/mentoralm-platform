'use client';
import Link from 'next/link';
import { adminHref } from '@/lib/platform/domains';
import { useAdminAccess } from '../AdminShell';
import { Pill } from '../Primitives';
import { SchoolBatches } from '../programs/SchoolBatches';
import { CourseMarketplacePanel } from '../marketplace/CourseMarketplacePanel';
import type { Builder } from './types';

export const courseSections = [
  { key: 'overview', label: 'Overview' },
  { key: 'curriculum', label: 'Curriculum' },
  { key: 'materials', label: 'Materials & Recordings' },
  { key: 'batches', label: 'Batches' },
  { key: 'classes', label: 'Classes' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'assessments', label: 'Assessments' },
  { key: 'resources', label: 'Resources' },
  { key: 'marketplace', label: 'Marketplace' },
  { key: 'readiness', label: 'Publication Readiness' },
  { key: 'certificates', label: 'Certificates' },
] as const;
export type CourseSection = (typeof courseSections)[number]['key'];
type CourseItem = { section: string; ref: string };

export function CourseNavigation({
  active,
  certificates,
  marketplace,
  onChange,
}: {
  active: CourseSection;
  certificates: boolean;
  marketplace: boolean;
  onChange: (section: CourseSection) => void;
}) {
  return (
    <div
      className="admin-tabs learning-context-nav"
      role="group"
      aria-label="Course sections"
    >
      {courseSections
        .filter(
          (section) =>
            (section.key !== 'certificates' || certificates) &&
            (section.key !== 'marketplace' || marketplace),
        )
        .map((section) => (
          <button
            key={section.key}
            aria-pressed={active === section.key}
            onClick={() => onChange(section.key)}
          >
            {section.label}
          </button>
        ))}
    </div>
  );
}

export function CourseContext({
  course,
  section,
  onOpenItem,
  onSectionChange,
}: {
  course: Builder;
  section: CourseSection;
  onOpenItem: (item: CourseItem) => void;
  onSectionChange: (section: CourseSection) => void;
}) {
  const { permissions } = useAdminAccess();
  const courseQuery = new URLSearchParams({ course: course.ref }).toString(),
    items = course.sections.flatMap((s) =>
      s.items.map((item) => ({ ...item, sectionRef: s.ref, section: s.title })),
    );
  if (section === 'overview')
    return (
      <section className="admin-card learning-context-panel">
        <h2>Course overview</h2>
        {course.description && <p>{course.description}</p>}
        <dl className="admin-key-values learning-course-overview">
          <div>
            <dt>Status</dt>
            <dd>{course.published ? 'Published' : 'Draft'}</dd>
          </div>
          <div>
            <dt>Curriculum sessions</dt>
            <dd>{course.sections.length}</dd>
          </div>
          <div>
            <dt>Learning items</dt>
            <dd>{items.length}</dd>
          </div>
        </dl>
        <div className="learning-context-actions">
          <button
            className="admin-button"
            onClick={() => onSectionChange('curriculum')}
          >
            Open Curriculum
          </button>
          <button
            className="admin-button secondary"
            onClick={() => onSectionChange('batches')}
          >
            View Batches
          </button>
        </div>
      </section>
    );
  if (section === 'batches') return <SchoolBatches course={course} />;
  if (section === 'marketplace')
    return permissions.includes('MARKETPLACE_MANAGE') ? (
      <CourseMarketplacePanel course={course} />
    ) : (
      <section className="admin-card learning-context-panel">
        <h2>Marketplace access required</h2>
        <p>
          Marketplace capability is checked separately from academic access.
        </p>
      </section>
    );
  if (section === 'readiness') {
    const rows = course.sections.flatMap((s, sectionIndex) => [
      {
        key: `section-${s.ref}`,
        label: `Session ${sectionIndex + 1}: ${s.title}`,
        detail: s.published ? 'Published' : 'Draft — hidden from students',
        published: s.published,
      },
      ...s.items.map((item) => ({
        key: item.ref,
        label: `${item.title} · ${item.type.replaceAll('_', ' ')}`,
        detail: item.published
          ? 'Published at item level; parent publication still applies'
          : 'Draft — hidden from students',
        published: item.published,
      })),
    ]);
    return (
      <section className="admin-card learning-context-panel">
        <h2>Independent publication gates</h2>
        <p className="admin-muted">
          This is an administrative status summary, not a student entitlement
          check. LMS access still requires each student’s existing entitlement,
          Enrollment, publication and exact Batch authorization.
        </p>
        <ul className="learning-context-list">
          <li className="learning-context-row">
            <div>
              <strong>Course: {course.title}</strong>
              <div className="learning-context-meta">
                {course.published
                  ? 'Published'
                  : 'Draft — all Course learning remains hidden'}
              </div>
            </div>
            <Pill tone={course.published ? 'good' : 'neutral'}>
              {course.published ? 'PUBLISHED' : 'DRAFT'}
            </Pill>
          </li>
          {rows.map((row) => (
            <li className="learning-context-row" key={row.key}>
              <div>
                <strong>{row.label}</strong>
                <div className="learning-context-meta">{row.detail}</div>
              </div>
              <Pill tone={row.published ? 'good' : 'neutral'}>
                {row.published ? 'PUBLISHED' : 'DRAFT'}
              </Pill>
            </li>
          ))}
        </ul>
        {!rows.length && (
          <p className="admin-empty">No curriculum content yet.</p>
        )}
        <p className="admin-muted">
          Batch scheduling, recording publication and Marketplace catalogue
          publication are separate gates. Open the relevant Course tab to
          inspect those exact records.
        </p>
      </section>
    );
  }
  if (section === 'materials') {
    const materials = items.filter((item) =>
      ['RESOURCE', 'ASSIGNMENT', 'LIVE_SESSION'].includes(item.type),
    );
    return (
      <section className="admin-card learning-context-panel">
        <h2>Materials &amp; recordings</h2>
        <p className="admin-muted">
          Resources and assignments belong to published curriculum items.
          Recordings belong to one scheduled Batch occurrence, never to the
          curriculum session by itself.
        </p>
        <ul className="learning-context-list">
          {materials.map((item) => (
            <li className="learning-context-row" key={item.ref}>
              <div>
                <strong>{item.title}</strong>
                <div className="learning-context-meta">
                  <span>{item.section}</span>
                  <Pill>{item.type.replaceAll('_', ' ')}</Pill>
                  <Pill>{item.published ? 'PUBLISHED' : 'DRAFT'}</Pill>
                  {item.type === 'LIVE_SESSION' && (
                    <span>{item.occurrences} Batch occurrences</span>
                  )}
                </div>
              </div>
              <button
                className="admin-button secondary"
                onClick={() =>
                  onOpenItem({ section: item.sectionRef, ref: item.ref })
                }
              >
                {item.type === 'LIVE_SESSION'
                  ? 'Manage occurrence materials'
                  : item.type === 'ASSIGNMENT'
                    ? 'Edit assignment'
                    : 'Manage resource'}
              </button>
            </li>
          ))}
        </ul>
        {!materials.length && (
          <p className="admin-empty">
            Add a Resource, Assignment or LIVE_SESSION from the Curriculum tab.
          </p>
        )}
      </section>
    );
  }
  if (section === 'certificates')
    return permissions.includes('CERTIFICATES_MANAGE') ? (
      <section className="admin-card learning-context-panel">
        <h2>Course certificates</h2>
        <p>Review issued certificates, eligibility and existing holds.</p>
        <p className="admin-muted">
          Certificates are {course.certificateEnabled ? 'enabled' : 'disabled'}{' '}
          for this course. Existing policy controls eligibility and issuance.
        </p>
        <Link
          className="admin-button secondary"
          href={`${adminHref('/admin/certificates')}?${courseQuery}`}
        >
          Open Course Certificates
        </Link>
      </section>
    ) : null;

  if (section === 'curriculum') return null;
  const content = {
    classes: {
      title: 'Course classes',
      description:
        'Open a live class item to manage its existing batch occurrences.',
      types: ['LIVE_SESSION'],
      empty: 'No live class items yet. Add a Live Session in Curriculum.',
    },
    assignments: {
      title: 'Course assignments',
      description: 'Configure assignments and review submitted work.',
      types: ['ASSIGNMENT'],
      empty: 'No assignments yet. Add an Assignment in Curriculum.',
    },
    assessments: {
      title: 'Course assessments',
      description: 'Configure quizzes and assessments, then review responses.',
      types: ['QUIZ', 'ASSESSMENT'],
      empty: 'No assessments yet. Add a Quiz or Assessment in Curriculum.',
    },
    resources: {
      title: 'Course resources',
      description: 'Open a resource to manage its existing content and file.',
      types: ['RESOURCE'],
      empty: 'No resources yet. Add a Resource in Curriculum.',
    },
  }[section];
  const filtered = items.filter((item) => content.types.includes(item.type));
  return (
    <section className="admin-card learning-context-panel">
      <div className="learning-context-heading">
        <div>
          <h2>{content.title}</h2>
          <p className="admin-muted">{content.description}</p>
        </div>
        <div className="learning-context-actions">
          {section === 'assignments' && (
            <>
              <Link
                className="admin-button secondary"
                href={`${adminHref('/admin/submissions')}?${courseQuery}`}
              >
                Review submissions
              </Link>
              <Link
                className="admin-text-link"
                href={adminHref('/admin/assignments')}
              >
                All assignments
              </Link>
            </>
          )}
          {section === 'assessments' && (
            <>
              <Link
                className="admin-button secondary"
                href={`${adminHref('/admin/attempts')}?${courseQuery}`}
              >
                Review responses
              </Link>
              <Link
                className="admin-text-link"
                href={adminHref('/admin/assessments')}
              >
                Question banks &amp; all assessments
              </Link>
            </>
          )}
          {section === 'classes' &&
            permissions.includes('ATTENDANCE_MANAGE') && (
              <Link
                className="admin-button secondary"
                href={`${adminHref('/admin/attendance')}?${courseQuery}`}
              >
                Course attendance
              </Link>
            )}
        </div>
      </div>
      <ul className="learning-context-list">
        {filtered.map((item) => (
          <li className="learning-context-row" key={item.ref}>
            <div>
              <strong>{item.title}</strong>
              <div className="learning-context-meta">
                <span>{item.section}</span>
                {section === 'assessments' && (
                  <span>{item.type === 'QUIZ' ? 'Quiz' : 'Assessment'}</span>
                )}
                {section === 'classes' && (
                  <span>{item.occurrences} batch occurrences</span>
                )}
                <Pill>{item.published ? 'PUBLISHED' : 'DRAFT'}</Pill>
              </div>
            </div>
            <button
              className="admin-button secondary"
              onClick={() =>
                onOpenItem({ section: item.sectionRef, ref: item.ref })
              }
            >
              Open{' '}
              {section === 'classes'
                ? 'class'
                : section === 'resources'
                  ? 'resource'
                  : section === 'assignments'
                    ? 'assignment'
                    : 'assessment'}
            </button>
          </li>
        ))}
      </ul>
      {!filtered.length && <p className="admin-empty">{content.empty}</p>}
      <button
        className="admin-text-link"
        onClick={() => onSectionChange('curriculum')}
      >
        Open Curriculum →
      </button>
    </section>
  );
}
