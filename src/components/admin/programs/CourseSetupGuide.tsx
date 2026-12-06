'use client';
import { useState } from 'react';
import type { Builder } from '../academic/types';
import type { CourseSection } from '../academic/CourseContext';

export function CourseSetupGuide({
  course,
  onOpen,
  onCreateSession,
  onCreateAssignment,
  onPublish,
  busy,
}: {
  course: Builder;
  onOpen: (section: CourseSection) => void;
  onCreateSession: () => void;
  onCreateAssignment: (sectionRef: string) => void;
  onPublish: () => void;
  busy: boolean;
}) {
  const [sectionRef, setSectionRef] = useState('');
  const sessions = course.sections;
  const items = sessions.flatMap((section) => section.items);
  const hasAssignment = items.some((item) => item.type === 'ASSIGNMENT');
  const hasLiveSession = items.some((item) => item.type === 'LIVE_SESSION');
  const selectedSection = sessions.some((section) => section.ref === sectionRef)
    ? sectionRef
    : sessions[0]?.ref || '';
  const steps = [
    { label: 'Course details', done: Boolean(course.title && course.description), detail: 'Name and describe the course', tab: 'overview' as CourseSection },
    { label: 'Build curriculum', done: sessions.length > 0 && items.length > 0, detail: 'Create sessions, lessons and learning resources', tab: 'curriculum' as CourseSection },
    { label: 'Create a batch', done: false, detail: 'Assign instructors and configure batch delivery', tab: 'batches' as CourseSection },
    { label: 'Add assignments', done: hasAssignment, detail: 'Add assignments inside a curriculum session', tab: 'assignments' as CourseSection },
    { label: 'Schedule live classes', done: hasLiveSession, detail: 'Add live learning items and schedule their batch occurrences', tab: 'classes' as CourseSection },
    { label: 'Review & publish', done: course.published, detail: 'Verify content visibility before publishing', tab: 'readiness' as CourseSection },
  ];
  return (
    <section className="admin-card learning-context-panel" aria-label="Guided course setup">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">Guided setup</p>
          <h2>Launch this course, step by step</h2>
          <p>Work in one course workspace. Your existing drafts and batch records stay intact.</p>
        </div>
      </div>
      <ol className="learning-context-list">
        {steps.map((step, index) => (
          <li className="learning-context-row" key={step.label}>
            <div>
              <strong>{index + 1}. {step.label}</strong>
              <div className="learning-context-meta">{step.detail}</div>
              {index === 2 && <div className="learning-context-meta">Batch status is checked in the Batches tab.</div>}
            </div>
            <div className="academic-actions">
              {step.done && <span className="admin-muted">✓ Ready</span>}
              <button type="button" className="admin-button secondary" onClick={() => onOpen(step.tab)}>
                {index === 5 ? 'Review' : 'Open'}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="academic-actions">
        <button type="button" className="admin-button secondary" onClick={onCreateSession}>
          + Add curriculum session
        </button>
        {sessions.length > 0 && (
          <>
            <label htmlFor="setup-assignment-session">Assignment session</label>
            <select id="setup-assignment-session" value={selectedSection} onChange={(event) => setSectionRef(event.target.value)}>
              {sessions.map((section) => <option key={section.ref} value={section.ref}>{section.title}</option>)}
            </select>
            <button type="button" className="admin-button secondary" onClick={() => onCreateAssignment(selectedSection)}>
              + Create assignment
            </button>
          </>
        )}
        <button type="button" className="admin-button secondary" onClick={() => onOpen('batches')}>
          Manage batches
        </button>
        <button type="button" className="admin-button" disabled={busy || course.published} onClick={() => onOpen('readiness')}>
          Review before publishing
        </button>
      </div>
      <p className="admin-muted">Publication, enrollment, payment and LMS access remain separate authorized actions. This guide does not bypass them.</p>
    </section>
  );
}
