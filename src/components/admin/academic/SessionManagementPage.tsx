'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { useAdminData } from '../client';
import { State, Pill } from '../Primitives';
import { StructureEditor } from './forms';
import { ItemEditor } from './ItemEditor';
import type { Builder } from './types';
import { SessionBuilder } from '../programs/SessionBuilder';
import { useState } from 'react';

export function SessionManagementPage({
  courseRef,
  sectionRef,
}: {
  courseRef: string;
  sectionRef: string;
}) {
  const router = useRouter();
  const workspace = useAdminData<Builder>(`academic/courses/${courseRef}`);
  const [structure, setStructure] = useState(false);
  const [item, setItem] = useState<string | null>(null);
  const course = workspace.data;
  const section = course?.sections.find(
    (candidate) => candidate.ref === sectionRef,
  );
  const index =
    course?.sections.findIndex((candidate) => candidate.ref === sectionRef) ??
    -1;
  const previous = index > 0 ? course?.sections[index - 1] : undefined;
  const next = index >= 0 ? course?.sections[index + 1] : undefined;

  return (
    <>
      <State {...workspace} />
      {section && course && (
        <>
          <nav
            className="admin-session-sequence"
            aria-label="Curriculum Session navigation"
          >
            <span>
              <Pill>{section.published ? 'PUBLISHED' : 'DRAFT'}</Pill>
              <span>
                Session {index + 1} of {course.sections.length} · {course.title}
              </span>
            </span>
            <div>
              {previous ? (
                <Link
                  className="admin-button secondary"
                  href={adminHref(
                    `/admin/courses/${courseRef}/sessions/${previous.ref}`,
                  )}
                >
                  Previous Session
                </Link>
              ) : (
                <span />
              )}
              {next && (
                <Link
                  className="admin-button secondary"
                  href={adminHref(
                    `/admin/courses/${courseRef}/sessions/${next.ref}`,
                  )}
                >
                  Next Session
                </Link>
              )}
            </div>
          </nav>
          <SessionBuilder
            key={section.ref}
            fullPage
            courseRef={courseRef}
            section={section}
            initialTab="Session Details"
            initialBatch={undefined}
            onClose={() =>
              router.push(adminHref(`/admin/courses/${courseRef}`))
            }
            onSaved={workspace.reload}
            onItem={(selected) => setItem(selected.ref)}
            onContent={() => setStructure(true)}
          />
          {structure && (
            <StructureEditor
              kind="item"
              courseRef={courseRef}
              sectionRef={section.ref}
              sessionLabels
              onClose={() => setStructure(false)}
              onSaved={workspace.reload}
            />
          )}
          {item && (
            <ItemEditor
              courseRef={courseRef}
              sectionRef={section.ref}
              itemRef={item}
              onClose={() => setItem(null)}
              onSaved={workspace.reload}
            />
          )}
        </>
      )}
      {course && !section && (
        <section className="admin-card">
          <h1>Session unavailable</h1>
          <p>This curriculum Session is not part of the selected Course.</p>
          <Link
            className="admin-button secondary"
            href={adminHref(`/admin/courses/${courseRef}`)}
          >
            Back to Course
          </Link>
        </section>
      )}
    </>
  );
}
