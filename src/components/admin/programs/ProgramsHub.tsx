'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminAccess } from '../AdminShell';
import { useAdminData } from '../client';
import { State, Pill } from '../Primitives';
import { TitleEditor, CourseEditor } from '../academic/forms';
import type { Programs, Courses } from '../academic/types';

export function ProgramsHub() {
  const router = useRouter();
  const { permissions } = useAdminAccess();
  const canManageAcademic = permissions.includes('ACADEMICS_MANAGE');
  const canManageMarketplace = permissions.includes('MARKETPLACE_MANAGE');
  const canManageBatches = permissions.includes('BATCHES_MANAGE');
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [selected, setSelected] = useState<{ ref: string; title: string } | null>(null);
  const [create, setCreate] = useState<'program' | 'course' | null>(null);
  const programs = useAdminData<Programs>(
    canManageAcademic ? `academic/programs?page=1&q=${encodeURIComponent(submitted)}` : null,
  );
  const courses = useAdminData<Courses>(
    canManageAcademic && selected
      ? `academic/courses?program=${encodeURIComponent(selected.ref)}&page=1`
      : null,
  );
  return (
    <div className="marketplace-admin">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">Learning operations</p>
          <h1>Programs</h1>
          <p>One place to organise a program, its courses, school batches and teaching.</p>
        </div>
        {canManageAcademic && (
          <button className="admin-button" type="button" onClick={() => setCreate('program')}>
            + Create Program
          </button>
        )}
      </div>
      <div className="admin-card" style={{ padding: 24, marginBottom: 20 }}>
        <h2>How program setup works</h2>
        <p className="admin-muted">
          First create a Program. Add its Basic and Advanced Courses, then assign a Batch to
          deliver the right curriculum to each school. Course publication and student
          access remain separate, deliberate actions.
        </p>
        <ol style={{ display: 'grid', gap: 8, paddingLeft: 22, marginTop: 16 }}>
          <li><strong>Program</strong> — name and organise the learning pathway.</li>
          <li><strong>Courses</strong> — build and publish the curriculum.</li>
          <li><strong>Batches</strong> — schedule school-specific teaching cohorts.</li>
          <li><strong>Registration</strong> — school-specific enrollment links are being built; do not enroll students through an unapproved shortcut.</li>
          <li><strong>Sessions</strong> — schedule classes and publish eligible learning materials.</li>
        </ol>
      </div>
      {!canManageAcademic ? (
        <section className="admin-card" style={{ padding: 24 }}>
          <h2>Academic management access required</h2>
          <p>You need ACADEMICS_MANAGE to create Programs and Courses. Existing marketplace permissions do not grant academic rights.</p>
          {canManageMarketplace && (
            <Link className="admin-button secondary" href={adminHref('/admin/marketplace')}>
              Open public catalogue
            </Link>
          )}
        </section>
      ) : (
        <>
          <section className="admin-card" style={{ padding: 24, marginBottom: 20 }}>
            <h2>Choose a Program</h2>
            <form
              className="admin-filters"
              onSubmit={(event) => {
                event.preventDefault();
                setSubmitted(search);
              }}
            >
              <label className="admin-search-field">
                <span className="sr-only">Search Programs</span>
                <input value={search} maxLength={100}
                  placeholder="Find a Program…" onChange={(event) => setSearch(event.target.value)} />
              </label>
              <button className="admin-button secondary">Search</button>
            </form>
            <State {...programs} />
            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              {programs.data?.rows.map((program) => (
                <button key={program.ref} type="button"
                  className="admin-card"
                  aria-pressed={selected?.ref === program.ref}
                  onClick={() => setSelected({ ref: program.ref, title: program.title })}
                  style={{
                    textAlign: 'left', padding: 16, cursor: 'pointer',
                    outline: selected?.ref === program.ref ? '2px solid var(--admin-accent, #704ac5)' : undefined,
                  }}>
                  <strong>{program.title}</strong>
                  <span className="admin-muted" style={{ display: 'block' }}>
                    {program.courses} {program.courses === 1 ? 'course' : 'courses'} · Open program setup
                  </span>
                </button>
              ))}
            </div>
            {programs.data && programs.data.rows.length === 0 && (
              <p className="admin-empty">No matching Programs. Create one to begin.</p>
            )}
            {programs.data && programs.data.total > programs.data.rows.length && (
              <p className="admin-muted">
                Showing the first page. Search by name to find another Program.
              </p>
            )}
          </section>
          {selected && (
            <section className="admin-card" style={{ padding: 24 }}>
              <div className="admin-page-heading">
                <div>
                  <p className="admin-eyebrow">Selected Program</p>
                  <h2>{selected.title}</h2>
                  <p>Courses share a Program, but each keeps its own curriculum and publication status.</p>
                </div>
                <button className="admin-button" type="button" onClick={() => setCreate('course')}>
                  + Add Course
                </button>
              </div>
              <State {...courses} />
              <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                {courses.data?.rows.map((course) => (
                  <div className="admin-card" key={course.ref}
                    style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div>
                      <strong>{course.title}</strong>
                      <div style={{ marginTop: 5 }}>
                        <Pill tone={course.published ? 'good' : 'neutral'}>
                          {course.published ? 'PUBLISHED' : 'DRAFT'}
                        </Pill>
                        <span className="admin-muted" style={{ marginLeft: 10 }}>
                          {course.sections} sections
                        </span>
                      </div>
                    </div>
                    <Link className="admin-button secondary" href={adminHref(`/admin/courses/${course.ref}?tab=curriculum`)}>
                      Build curriculum →
                    </Link>
                  </div>
                ))}
              </div>
              {courses.data && courses.data.rows.length === 0 && (
                <p className="admin-empty">No Courses yet. Add Basic or Advanced to this Program.</p>
              )}
              <div className="academic-actions" style={{ marginTop: 20 }}>
                {canManageBatches && (
                  <Link className="admin-button secondary" href={adminHref('/admin/batches')}>
                    Manage school batches →
                  </Link>
                )}
                {canManageMarketplace && (
                  <Link className="admin-button secondary" href={adminHref('/admin/marketplace')}>
                    Manage public catalogue →
                  </Link>
                )}
              </div>
              <p className="admin-muted" style={{ marginTop: 12 }}>
                Marketplace publication does not itself enroll students or grant LMS access.
                School registration links and the unified delivery workflow will be enabled
                only after their separate authorization and security checks pass.
              </p>
            </section>
          )}
        </>
      )}
      {create === 'program' && (
        <TitleEditor kind="programs" onClose={() => setCreate(null)}
          onSaved={() => { programs.reload(); setSelected(null); }} />
      )}
      {create === 'course' && selected && (
        <CourseEditor programId={selected.ref} onClose={() => setCreate(null)}
          onSaved={(ref) => router.push(adminHref(`/admin/courses/${ref}?tab=curriculum`))} />
      )}
    </div>
  );
}
