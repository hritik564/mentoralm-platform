'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { adminHref } from '@/lib/platform/domains';
import { learningRecordingGroup } from '@/lib/admin/learning';
import { useAdminAccess } from './AdminShell';
import { useAdminData } from './client';
import { DateTimeText, Pager, Pill, State, Table } from './Primitives';
import type { BatchDetail, BatchList } from './types';

export function LearningSessions({
  recordings = false,
}: {
  recordings?: boolean;
}) {
  const search = useSearchParams();
  const batchRef = search.get('batch');
  const base = recordings
    ? '/admin/learning/recordings'
    : '/admin/learning/classes';
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">Learning workspace</p>
          <h1>{recordings ? 'Recordings' : 'Live Classes'}</h1>
          <p>
            {recordings
              ? 'Review recording readiness and manage published sessions.'
              : 'Today, upcoming and past classes for your selected Batch.'}
          </p>
        </div>
      </div>
      {recordings && (
        <section className="admin-card learning-provider-note">
          <h2>Recording publishing is not configured</h2>
          <p className="admin-muted">
            Private upload, processing and new publication require a configured
            storage provider. Existing metadata and unpublish controls remain
            available. Watching recordings never changes attendance.
          </p>
        </section>
      )}
      {batchRef ? (
        <SelectedBatch
          key={batchRef}
          batchRef={batchRef}
          recordings={recordings}
          base={base}
        />
      ) : (
        <BatchPicker recordings={recordings} base={base} />
      )}
    </>
  );
}
function BatchPicker({
  recordings,
  base,
}: {
  recordings: boolean;
  base: string;
}) {
  const [page, setPage] = useState(1),
    [q, setQ] = useState('');
  const request = useAdminData<BatchList>(
    `batches?${new URLSearchParams({ page: String(page), q })}`,
  );
  return (
    <section className="admin-card admin-list-card">
      <header className="learning-picker-heading">
        <h2>Choose a Batch</h2>
        <p className="admin-muted">
          View {recordings ? 'recordings' : 'classes'} within one Batch.
          Scheduling continues in its existing Live Sessions workspace.
        </p>
      </header>
      <form
        className="admin-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(String(new FormData(e.currentTarget).get('q') || ''));
          setPage(1);
        }}
      >
        <label className="admin-search-field">
          <span className="sr-only">Search Batches</span>
          <input
            name="q"
            maxLength={100}
            placeholder="Find a Batch by name or code…"
          />
        </label>
        <button className="admin-button secondary" type="submit">
          Search Batches
        </button>
      </form>
      <State {...request} />
      {request.data && (
        <>
          <Table
            caption={
              recordings ? 'Batch recording management' : 'Batch live classes'
            }
            headers={['Batch', 'Learning scope', 'Status', 'Action']}
          >
            {request.data.rows.map((batch) => (
              <tr key={batch.ref}>
                <td>
                  <strong>{batch.name}</strong>
                  <small>{batch.code}</small>
                </td>
                <td>{batch.scope}</td>
                <td>
                  <Pill>{batch.status}</Pill>
                </td>
                <td>
                  <Link
                    className="admin-text-link"
                    href={`${adminHref(base)}?${new URLSearchParams({ batch: batch.ref })}`}
                  >
                    {recordings ? 'View recordings' : 'View classes'} →
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
          {!request.data.rows.length && (
            <div className="admin-empty">
              <h2>No matching Batches</h2>
              <p>Create a Batch before scheduling its first class.</p>
              <Link
                className="admin-button secondary"
                href={`${adminHref('/admin/batches')}?create=batch`}
              >
                Create Batch
              </Link>
            </div>
          )}
          <Pager page={page} total={request.data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
function SelectedBatch({
  batchRef,
  recordings,
  base,
}: {
  batchRef: string;
  recordings: boolean;
  base: string;
}) {
  const [activeGroup, setActiveGroup] = useState<
    'To Schedule' | 'Today' | 'Upcoming' | 'Past'
  >('To Schedule');
  const [sessionPage, setSessionPage] = useState(1);
  const liveGroups = ['To Schedule', 'Today', 'Upcoming', 'Past'] as const;
  const requestPath = recordings
    ? `batches/${encodeURIComponent(batchRef)}?page=1`
    : `batches/${encodeURIComponent(batchRef)}?page=1&sessionGroup=${encodeURIComponent(activeGroup)}&sessionPage=${sessionPage}`;
  const request = useAdminData<BatchDetail>(requestPath);
  const { permissions } = useAdminAccess();
  const batch = request.data;
  const groups = [
    'Needs Publishing',
    'Published',
    'Processing / Unavailable',
  ] as const;
  return (
    <>
      <Link className="admin-back" href={adminHref(base)}>
        ← Choose another Batch
      </Link>
      <State {...request} />
      {batch && (
        <>
          <section className="admin-card learning-selected-batch">
            <div>
              <h2>{batch.name}</h2>
              <p className="admin-muted">
                {batch.scope} · {batch.code}
              </p>
              <p className="admin-muted learning-context-note">
                {recordings
                  ? 'Recording history for this Batch.'
                  : `Class times in ${batch.timezone}; each scheduled occurrence is listed separately.`}
              </p>
            </div>
            <div className="learning-context-actions">
              <Link
                className="admin-button secondary"
                href={`${adminHref(`/admin/batches/${batch.ref}`)}?tab=${recordings ? 'recordings' : 'sessions'}`}
              >
                Open Batch {recordings ? 'Recordings' : 'Live Sessions'}
              </Link>
              {!recordings && (
                <Link
                  className="admin-button"
                  href={`${adminHref(`/admin/batches/${batch.ref}`)}?tab=sessions&create=session`}
                >
                  Schedule Class
                </Link>
              )}
            </div>
          </section>
          {!recordings && (
            <div
              className="learning-category-tabs"
              role="tablist"
              aria-label="Live class categories"
              onKeyDown={(event) => {
                const index = liveGroups.indexOf(activeGroup);
                let next: number;
                if (event.key === 'ArrowRight')
                  next = (index + 1) % liveGroups.length;
                else if (event.key === 'ArrowLeft')
                  next = (index - 1 + liveGroups.length) % liveGroups.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = liveGroups.length - 1;
                else return;
                event.preventDefault();
                const group = liveGroups[next];
                setActiveGroup(group);
                setSessionPage(1);
                requestAnimationFrame(() =>
                  document
                    .getElementById(
                      `learning-tab-${group.toLowerCase().replaceAll(' ', '-')}`,
                    )
                    ?.focus(),
                );
              }}
            >
              {liveGroups.map((group) => (
                <button
                  key={group}
                  id={`learning-tab-${group.toLowerCase().replaceAll(' ', '-')}`}
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === group}
                  aria-controls="live-class-tab-panel"
                  tabIndex={activeGroup === group ? 0 : -1}
                  onClick={() => {
                    setActiveGroup(group);
                    setSessionPage(1);
                  }}
                >
                  <span>{group}</span>
                  <span
                    className="learning-tab-count"
                    aria-label={`${batch.sessionCounts[group]} ${group === 'To Schedule' ? 'sessions' : 'classes'}`}
                  >
                    {batch.sessionCounts[group]}
                  </span>
                </button>
              ))}
            </div>
          )}
          {recordings ? (
            groups.map((group) => {
              const rows = batch.sessions
                .filter(
                  (session) =>
                    learningRecordingGroup(session.recording) === group,
                )
                .sort((a, b) => b.starts.localeCompare(a.starts));
              return (
                <section
                  className="admin-card learning-session-group"
                  key={group}
                  aria-label={group}
                >
                  <header className="admin-card-heading">
                    <h2>{group}</h2>
                    <span className="admin-muted">
                      {rows.length} {recordings ? 'sessions' : 'classes'}
                    </span>
                  </header>
                  {rows.length ? (
                    <ul className="learning-context-list">
                      {rows.map((session) => (
                        <li key={session.ref} className="learning-context-row">
                          <div>
                            <strong>
                              {recordings
                                ? session.recording?.title || session.title
                                : session.title}
                            </strong>
                            <p className="learning-session-meta">
                              {session.itemTitle || 'No linked learning item'} ·{' '}
                              {session.instructorName ||
                                'Instructor not assigned'}
                            </p>
                            <span className="learning-session-meta">
                              <DateTimeText
                                value={session.starts}
                                timezone={session.timezone}
                              />
                            </span>
                            <div className="learning-context-meta">
                              <Pill>
                                {recordings
                                  ? session.recording?.cleanupPending
                                    ? 'Cleanup pending'
                                    : session.recording?.status ||
                                      'No recording'
                                  : session.status}
                              </Pill>
                              {session.courseRef &&
                                permissions.includes('ACADEMICS_MANAGE') && (
                                  <Link
                                    className="admin-text-link"
                                    href={`${adminHref(`/admin/courses/${session.courseRef}`)}?tab=classes`}
                                  >
                                    Open Course
                                  </Link>
                                )}
                            </div>
                          </div>
                          <Link
                            className="admin-button secondary"
                            href={
                              recordings
                                ? `${adminHref(`/admin/batches/${batch.ref}`)}?${new URLSearchParams({ tab: 'recordings', session: session.ref })}`
                                : adminHref(
                                    `/admin/learning/classes/${session.ref}`,
                                  )
                            }
                          >
                            {recordings ? 'Manage recording' : 'Manage class'}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="admin-muted">
                      {recordings
                        ? 'No sessions in this recording group.'
                        : `No ${group.toLowerCase()} classes in this Batch view.`}
                    </p>
                  )}
                </section>
              );
            })
          ) : (
            <section
              className="admin-card learning-session-group"
              role="tabpanel"
              id="live-class-tab-panel"
              aria-labelledby={`learning-tab-${activeGroup.toLowerCase().replaceAll(' ', '-')}`}
            >
              <header className="admin-card-heading">
                <h2>{activeGroup}</h2>
                <span className="admin-muted">
                  {batch.sessionCounts[activeGroup]}{' '}
                  {activeGroup === 'To Schedule' ? 'sessions' : 'classes'}
                </span>
              </header>
              {activeGroup === 'To Schedule' ? (
                batch.scheduleNeeds.length ? (
                  <ul className="learning-context-list">
                    {batch.scheduleNeeds.map((section) => (
                      <li className="learning-context-row" key={section.ref}>
                        <div>
                          <strong>
                            Session {section.position}: {section.title}
                          </strong>
                          <p className="learning-session-meta">
                            Published curriculum content, not yet scheduled for
                            this Batch.
                          </p>
                        </div>
                        {permissions.includes('BATCHES_MANAGE') &&
                          batch.courseRef && (
                            <Link
                              className="admin-button secondary"
                              href={`${adminHref(`/admin/courses/${batch.courseRef}`)}?${new URLSearchParams({ session: section.ref, sessionTab: 'Batch Scheduling', batch: batch.ref })}`}
                            >
                              Schedule class
                            </Link>
                          )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="admin-empty">
                    <h3>Everything is scheduled</h3>
                    <p>
                      Published curriculum Sessions with no active occurrence
                      will appear here.
                    </p>
                  </div>
                )
              ) : batch.sessions.length ? (
                <>
                  <ul className="learning-context-list">
                    {batch.sessions.map((session) => (
                      <li key={session.ref} className="learning-context-row">
                        <div>
                          <strong>{session.title}</strong>
                          <p className="learning-session-meta">
                            {session.curriculumSession ||
                              session.itemTitle ||
                              'No linked curriculum Session'}{' '}
                            ·{' '}
                            {session.instructorName ||
                              'Instructor not assigned'}
                          </p>
                          <span className="learning-session-meta">
                            <DateTimeText
                              value={session.starts}
                              timezone={session.timezone}
                            />
                          </span>
                          <div className="learning-context-meta">
                            {session.status === 'SCHEDULED' && (
                              <>
                                <Pill>
                                  {session.readiness.status ===
                                  'SETUP_INCOMPLETE'
                                    ? 'Setup Incomplete'
                                    : session.readiness.status ===
                                        'MISSING_LINK'
                                      ? 'Missing Link'
                                      : session.readiness.status ===
                                          'MISSING_INSTRUCTOR'
                                        ? 'Missing Instructor'
                                        : 'Ready'}
                                </Pill>
                                {session.readiness.missing.length > 0 && (
                                  <span className="learning-session-meta">
                                    Missing:{' '}
                                    {session.readiness.missing.join(', ')}
                                  </span>
                                )}
                              </>
                            )}
                            <Pill>{session.status}</Pill>
                          </div>
                        </div>
                        <Link
                          className="admin-button secondary"
                          href={adminHref(
                            `/admin/learning/classes/${session.ref}`,
                          )}
                        >
                          Manage class
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Pager
                    page={sessionPage}
                    total={batch.sessionTotal}
                    onPage={setSessionPage}
                  />
                </>
              ) : (
                <div className="admin-empty">
                  <h3>No {activeGroup.toLowerCase()} classes</h3>
                  <p>
                    {activeGroup === 'Today'
                      ? 'There are no classes scheduled for this Batch’s local day.'
                      : activeGroup === 'Upcoming'
                        ? 'Scheduled classes will appear here once an occurrence is created.'
                        : 'Held and cancelled occurrences remain listed here as history.'}
                  </p>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
