'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminAccess } from '../AdminShell';
import { useAdminData } from '../client';
import { AdminIcon } from '../AdminIcon';
import { Pager, State } from '../Primitives';
import type { Programs } from '../academic/types';
import { CreateProgramWizard } from './CreateProgramWizard';
import { ProgramMetadataEditor } from './ProgramMetadataEditor';

export function ProgramsHub() {
  const router = useRouter(),
    searchParams = useSearchParams(),
    { permissions } = useAdminAccess(),
    academic = permissions.includes('ACADEMICS_MANAGE'),
    [search, setSearch] = useState(''),
    [query, setQuery] = useState(''),
    [page, setPage] = useState(1),
    [wizardOpen, setWizardOpen] = useState(false),
    [editing, setEditing] = useState<Programs['rows'][number] | null>(null);
  const programs = useAdminData<Programs>(
    academic
      ? `academic/programs?${new URLSearchParams({ page: String(page), q: query })}`
      : null,
  );
  const createProgramRequested = searchParams.get('create') === 'program';

  return (
    <div className="programs-workspace">
      <div className="admin-page-heading programs-heading">
        <div>
          <p className="admin-eyebrow">Academics</p>
          <h1>Programs</h1>
          <p>Shape a learning pathway, then build each Course on its own.</p>
        </div>
        {academic && (
          <button
            className="admin-button"
            type="button"
            onClick={() => setWizardOpen(true)}
          >
            <AdminIcon name="plus" /> Create Program
          </button>
        )}
      </div>

      {!academic ? (
        <section className="admin-card programs-access-card">
          <span className="program-access-icon" aria-hidden="true">
            <AdminIcon name="shield" />
          </span>
          <h2>Academic management access required</h2>
          <p>Your permissions do not include Program or Course authoring.</p>
        </section>
      ) : (
        <>
          <form
            className="program-directory-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              setQuery(search.trim());
              setPage(1);
            }}
          >
            <label htmlFor="program-directory-search">
              <span>Find a Program</span>
              <input
                id="program-directory-search"
                value={search}
                maxLength={100}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by Program name"
              />
            </label>
            <button className="admin-button secondary" type="submit">
              Search
            </button>
            {query && (
              <button
                className="admin-text-link"
                type="button"
                onClick={() => {
                  setSearch('');
                  setQuery('');
                  setPage(1);
                }}
              >
                Clear search
              </button>
            )}
          </form>

          <State {...programs} />
          {programs.data && (
            <>
              {programs.data.rows.length ? (
                <section
                  className="program-directory-grid"
                  aria-label="Programs"
                >
                  {programs.data.rows.map((program) => (
                    <article
                      className="program-directory-card"
                      key={program.ref}
                    >
                      <div className="program-card-art">
                        {program.thumbnailPath ? (
                          <Image
                            src={program.thumbnailPath}
                            alt=""
                            fill
                            sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw"
                          />
                        ) : (
                          <div
                            className="program-card-placeholder"
                            aria-hidden="true"
                          >
                            <span className="program-card-orbit program-card-orbit-one" />
                            <span className="program-card-orbit program-card-orbit-two" />
                            <span className="program-card-mark">M.</span>
                            <span className="program-card-spark">✦</span>
                          </div>
                        )}
                        <span className="program-course-count">
                          <AdminIcon name="courses" />
                          {program.courses}{' '}
                          {program.courses === 1 ? 'Course' : 'Courses'}
                        </span>
                      </div>
                      <div className="program-card-content">
                        <h2>{program.title}</h2>
                        <p className={program.description ? '' : 'is-empty'}>
                          {program.description ||
                            'A learning pathway ready to take shape.'}
                        </p>
                        <div className="program-card-actions">
                          <Link
                            className="admin-button"
                            href={adminHref(`/admin/programs/${program.ref}`)}
                          >
                            Manage Program <span aria-hidden="true">→</span>
                          </Link>
                          <Link
                            className="admin-button secondary"
                            href={`${adminHref('/admin/courses')}?program=${encodeURIComponent(program.ref)}`}
                          >
                            View Courses
                          </Link>
                          {program.courses === 0 && (
                            <Link
                              className="program-add-first-course"
                              href={`${adminHref(`/admin/programs/${program.ref}`)}?addCourse=1`}
                            >
                              Add First Course
                            </Link>
                          )}
                          <button
                            className="program-edit-action"
                            type="button"
                            onClick={() => setEditing(program)}
                          >
                            Edit Program
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </section>
              ) : (
                <section className="admin-card programs-empty-state">
                  <span className="program-empty-art" aria-hidden="true">
                    <AdminIcon name="programs" />
                  </span>
                  <p className="admin-eyebrow">
                    {query
                      ? 'No matching results'
                      : 'Your workspace starts here'}
                  </p>
                  <h2>
                    {query ? 'No Programs found' : 'Create your first Program'}
                  </h2>
                  <p>
                    {query
                      ? 'Try another name or clear the search to see every Program.'
                      : 'A Program brings related Courses together while each Course keeps its own curriculum and publication status.'}
                  </p>
                  {query ? (
                    <button
                      className="admin-button secondary"
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setQuery('');
                        setPage(1);
                      }}
                    >
                      Clear search
                    </button>
                  ) : (
                    <button
                      className="admin-button"
                      type="button"
                      onClick={() => setWizardOpen(true)}
                    >
                      <AdminIcon name="plus" /> Create Program
                    </button>
                  )}
                </section>
              )}
              <Pager page={page} total={programs.data.total} onPage={setPage} />
            </>
          )}
          <p className="programs-boundary">
            Program setup does not publish Courses, enroll students, take
            payment, or grant LMS access.
          </p>
        </>
      )}

      {(wizardOpen || createProgramRequested) && (
        <CreateProgramWizard
          onClose={() => {
            setWizardOpen(false);
            if (createProgramRequested)
              router.replace(adminHref('/admin/programs'));
          }}
          onCreated={(ref) => router.push(adminHref(`/admin/programs/${ref}`))}
        />
      )}
      {editing && (
        <ProgramMetadataEditor
          program={editing}
          onClose={() => setEditing(null)}
          onSaved={programs.reload}
        />
      )}
    </div>
  );
}
