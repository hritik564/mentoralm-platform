'use client';
import { useState } from 'react';
import { LmsIcon, LmsStatusBadge } from './LmsPrimitives';
import { LmsSearch, LmsFilter, filterOptions } from './LmsFilters';
import Link from 'next/link';
import type { LearningCourse, LearningRepository } from '@/lib/lms/learning';
import { lmsHref, learningItemHref } from '@/lib/platform/domains';
import { groupLearningCourses } from '@/lib/lms/student-dashboard';
export function LearningCourses({ courses }: { courses: LearningCourse[] }) {
  if (!courses.length)
    return (
      <p className="lms-empty">No enrolled courses with learning access yet.</p>
    );
  return (
    <div className="lms-program-groups">
      {groupLearningCourses(courses).map((group, groupIndex) => (
        <section
          className="lms-program-group"
          key={`${group.title}-${groupIndex}`}
          aria-labelledby={`lms-program-group-${groupIndex}`}
        >
          <h3 id={`lms-program-group-${groupIndex}`}>{group.title}</h3>
          <ul className="lms-list l2-course-list">
            {group.courses.map((course) => (
              <li key={course.id}>
                <div className="lms-row-main">
                  <span className="lms-status lms-status--success">
                    Enrolled
                  </span>
                  <h4>{course.title}</h4>
                  {course.description && <p>{course.description}</p>}
                  {course.progress.percentage !== null ? (
                    <>
                      <progress
                        aria-label={`Course progress: ${course.title}`}
                        max="100"
                        value={course.progress.percentage}
                      />
                      <p>
                        {course.academicCompletionEnabled ||
                        course.hasAcademicItems
                          ? 'Course'
                          : 'Lesson'}{' '}
                        progress {course.progress.percentage}% ·{' '}
                        {course.progress.completedItems}/
                        {course.progress.requiredItems} required{' '}
                        {course.hasAcademicItems ? 'learning items' : 'lessons'}
                      </p>
                    </>
                  ) : (
                    <p>No required learning items yet.</p>
                  )}
                  {course.progress.nextItem && (
                    <p>Next: {course.progress.nextItem.title}</p>
                  )}
                  {course.progress.lastAccessedAt && (
                    <small>
                      Last accessed{' '}
                      <time dateTime={course.progress.lastAccessedAt}>
                        {new Date(
                          course.progress.lastAccessedAt,
                        ).toLocaleDateString('en-GB', { timeZone: 'UTC' })}
                      </time>
                    </small>
                  )}
                </div>
                <div className="lms-course-actions">
                  <Link
                    className="lms-action"
                    prefetch={false}
                    href={
                      course.progress.nextItem
                        ? learningItemHref(course.id, course.progress.nextItem)
                        : lmsHref(`/learn/courses/${course.id}`)
                    }
                  >
                    Continue Learning
                    <span className="sr-only">: {course.title}</span> →
                  </Link>
                  <Link
                    className="lms-action lms-action--secondary"
                    prefetch={false}
                    href={lmsHref(`/learn/courses/${course.id}`)}
                  >
                    View curriculum
                    <span className="sr-only">: {course.title}</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
export function LearningResources({
  resources,
  emptyMessage,
  showFileNames = false,
}: {
  resources: Awaited<ReturnType<LearningRepository['resources']>>;
  emptyMessage?: string;
  showFileNames?: boolean;
}) {
  const [search, setSearch] = useState(''),
    [section, setSection] = useState(''),
    [type, setType] = useState(''),
    [sort, setSort] = useState('outline');
  const visible = resources
    .filter(
      (r) =>
        r.title.toLowerCase().includes(search.toLowerCase()) &&
        (!section || r.section === section) &&
        (!type || r.mimeType === type),
    )
    .slice()
    .sort((a, b) => (sort === 'title' ? a.title.localeCompare(b.title) : 0));
  return (
    <>
      <div className="lms-toolbar">
        <LmsSearch
          label="Search resources"
          value={search}
          onChange={setSearch}
        />
        <LmsFilter
          label="Section"
          value={section}
          onChange={setSection}
          options={filterOptions(
            resources.map((r) => r.section),
            'All sections',
          )}
        />
        <LmsFilter
          label="File type"
          value={type}
          onChange={setType}
          options={filterOptions(
            resources.map((r) => r.mimeType),
            'All types',
          )}
        />
        <LmsFilter
          label="Sort resources"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'outline', label: 'Course order' },
            { value: 'title', label: 'Title A–Z' },
          ]}
        />
        <span role="status" className="lms-result-count">
          {visible.length} resource{visible.length === 1 ? '' : 's'}
        </span>
      </div>
      {visible.length ? (
        <ul className="lms-dense-list">
          {visible.map((resource) => (
            <li
              className="lms-learning-row"
              key={resource.id}
              id={`resource-${resource.id}`}
            >
              <span className="lms-row-icon">
                <LmsIcon name="resource" />
              </span>
              <div className="lms-row-main">
                <span className="lms-eyebrow">
                  {resource.course} · {resource.section}
                </span>
                <h3>{resource.title}</h3>
                {resource.description && <p>{resource.description}</p>}
                {showFileNames && (
                  <p className="lms-resource-filename">{resource.fileName}</p>
                )}
                <span className="lms-status">
                  {resource.mimeType.replace('application/', '')}
                </span>
              </div>
              {resource.available ? (
                <div className="l2-resource-actions">
                  <a
                    className="lms-action lms-action--secondary"
                    href={`/api/lms/courses/${resource.courseId}/resources/${resource.id}/media`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View ↗
                  </a>
                  {resource.downloadAllowed && (
                    <a
                      className="lms-action lms-action--secondary"
                      href={`/api/lms/courses/${resource.courseId}/resources/${resource.id}/media?download=1`}
                    >
                      Download
                    </a>
                  )}
                </div>
              ) : (
                <LmsStatusBadge status="Unavailable" />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="lms-empty">
          {emptyMessage ||
            'No learning resources available yet. Course materials shared with you will appear here.'}
        </p>
      )}
    </>
  );
}
