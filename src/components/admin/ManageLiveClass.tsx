'use client';

import Link from 'next/link';
import { useState } from 'react';
import { adminHref } from '@/lib/platform/domains';
import { adminRequest, useAdminData } from './client';
import { Pill, State } from './Primitives';
import { useAdminAccess } from './AdminShell';

type LiveClass = {
  ref: string;
  batchRef: string;
  batchName: string;
  batchCode: string;
  courseRef: string | null;
  courseTitle: string | null;
  sectionRef: string | null;
  sectionTitle: string | null;
  itemTitle: string | null;
  title: string;
  instructorRef: string | null;
  instructorName: string | null;
  instructorAssigned: boolean;
  startsAt: string;
  endsAt: string;
  timezone: string;
  status: 'SCHEDULED' | 'HELD' | 'CANCELLED';
  completedAt: string | null;
  meetingUrl: string | null;
  meetingLinkPublished: boolean;
  manualMeetingReference: string | null;
  providerWebinarConfigured: boolean;
  recordingStatus: string;
  recordingPublished: boolean;
  attendanceCount: number;
  readiness:
    'READY' | 'MISSING_INSTRUCTOR' | 'MISSING_LINK' | 'SETUP_INCOMPLETE';
  guided: boolean;
};

function date(value: string, timezone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(value));
}

export function ManageLiveClass({ reference }: { reference: string }) {
  const { permissions } = useAdminAccess();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const request = useAdminData<LiveClass>(
    `sessions/${encodeURIComponent(reference)}`,
    String(refresh),
  );
  const liveClass = request.data;

  async function cancel() {
    if (!liveClass || !window.confirm('Cancel this scheduled class?')) return;
    setBusy(true);
    setNotice('');
    try {
      await adminRequest(
        `sessions/${encodeURIComponent(reference)}/cancel`,
        {},
      );
      setNotice('Class cancelled. Student meeting access is unpublished.');
      setRefresh((value) => value + 1);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Unable to cancel class.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-workspace manage-live-class">
      <Link className="admin-back" href={adminHref('/admin/learning/classes')}>
        ← Live Classes
      </Link>
      <State {...request} />
      {liveClass && (
        <>
          <header className="admin-page-heading">
            <div>
              <p className="admin-eyebrow">Live Class management</p>
              <h1>{liveClass.title}</h1>
              <p>
                {liveClass.courseTitle || 'Course unavailable'} ·{' '}
                {liveClass.sectionTitle ||
                  liveClass.itemTitle ||
                  'Session not linked'}
              </p>
            </div>
            <Pill tone={liveClass.readiness === 'READY' ? 'good' : 'neutral'}>
              {liveClass.readiness === 'READY'
                ? 'READY'
                : liveClass.readiness === 'SETUP_INCOMPLETE'
                  ? 'SETUP INCOMPLETE'
                  : liveClass.readiness === 'MISSING_INSTRUCTOR'
                    ? 'MISSING INSTRUCTOR'
                    : 'MISSING LINK'}
            </Pill>
          </header>

          <section
            className="admin-card live-class-detail-card"
            aria-labelledby="class-details-heading"
          >
            <div className="admin-card-heading">
              <div>
                <p className="admin-eyebrow">Assigned delivery</p>
                <h2 id="class-details-heading">Class details</h2>
              </div>
              <Pill>
                {liveClass.status === 'SCHEDULED'
                  ? 'UPCOMING'
                  : liveClass.status}
              </Pill>
            </div>
            <dl className="live-class-details">
              <div>
                <dt>Course</dt>
                <dd>{liveClass.courseTitle || 'Not assigned'}</dd>
              </div>
              <div>
                <dt>Curriculum Session</dt>
                <dd>
                  {liveClass.sectionTitle ||
                    liveClass.itemTitle ||
                    'Not linked'}
                </dd>
              </div>
              <div>
                <dt>Batch</dt>
                <dd>
                  {liveClass.batchName} <span>({liveClass.batchCode})</span>
                </dd>
              </div>
              <div>
                <dt>Instructor</dt>
                <dd>
                  {liveClass.instructorAssigned
                    ? liveClass.instructorName || 'Assigned instructor'
                    : 'Missing Instructor'}
                </dd>
              </div>
              <div>
                <dt>Starts</dt>
                <dd>{date(liveClass.startsAt, liveClass.timezone)}</dd>
              </div>
              <div>
                <dt>Ends</dt>
                <dd>{date(liveClass.endsAt, liveClass.timezone)}</dd>
              </div>
              <div>
                <dt>Timezone</dt>
                <dd>{liveClass.timezone}</dd>
              </div>
              <div>
                <dt>Meeting link</dt>
                <dd>
                  {liveClass.meetingUrl && liveClass.meetingLinkPublished ? (
                    <a
                      className="admin-text-link"
                      href={liveClass.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Published manual meeting link ↗
                    </a>
                  ) : liveClass.manualMeetingReference ? (
                    'Manual meeting reference configured; publish/access state is managed in Live Sessions.'
                  ) : (
                    'Missing Link'
                  )}
                </dd>
              </div>
              <div>
                <dt>Class readiness</dt>
                <dd>
                  {liveClass.readiness === 'READY'
                    ? 'Ready'
                    : liveClass.readiness === 'SETUP_INCOMPLETE'
                      ? 'Setup Incomplete — instructor and link needed'
                      : liveClass.readiness === 'MISSING_INSTRUCTOR'
                        ? 'Missing Instructor'
                        : 'Setup Incomplete — Missing Link'}
                </dd>
              </div>
              <div>
                <dt>Completion</dt>
                <dd>
                  {liveClass.completedAt
                    ? date(liveClass.completedAt, liveClass.timezone)
                    : 'No completion timestamp recorded'}
                </dd>
              </div>
            </dl>
            {liveClass.providerWebinarConfigured && (
              <p className="admin-muted">
                Provider association exists; no provider classroom handoff is
                initiated from this page.
              </p>
            )}
            {notice && (
              <p role="status" className="admin-notice">
                {notice}
              </p>
            )}
            <div className="academic-actions live-class-actions">
              {liveClass.sectionRef && liveClass.courseRef ? (
                <Link
                  className="admin-button"
                  href={`${adminHref(`/admin/courses/${liveClass.courseRef}`)}?${new URLSearchParams({ session: liveClass.sectionRef, sessionTab: 'Batch Scheduling', batch: liveClass.batchRef, occurrence: liveClass.ref })}`}
                >
                  Edit / Reschedule
                </Link>
              ) : (
                <Link
                  className="admin-button"
                  href={`${adminHref(`/admin/batches/${liveClass.batchRef}`)}?tab=sessions&session=${encodeURIComponent(liveClass.ref)}`}
                >
                  Edit / Reschedule in Batch sessions
                </Link>
              )}
              {liveClass.status === 'SCHEDULED' && (
                <button
                  className="admin-danger-button"
                  type="button"
                  disabled={
                    busy ||
                    liveClass.attendanceCount > 0 ||
                    liveClass.recordingStatus !== 'NO_RECORDING'
                  }
                  onClick={cancel}
                >
                  {busy ? 'Cancelling…' : 'Cancel class'}
                </button>
              )}
            </div>
            {liveClass.status === 'SCHEDULED' &&
              (liveClass.attendanceCount > 0 ||
                liveClass.recordingStatus !== 'NO_RECORDING') && (
                <p className="admin-muted">
                  This class has attendance or recording history and cannot be
                  cancelled here.
                </p>
              )}
          </section>

          <section
            className="admin-card"
            aria-labelledby="class-operations-heading"
          >
            <div className="admin-card-heading">
              <div>
                <p className="admin-eyebrow">Existing authorized workspaces</p>
                <h2 id="class-operations-heading">Class operations</h2>
              </div>
            </div>
            <div className="academic-actions">
              {permissions.includes('ATTENDANCE_MANAGE') && (
                <Link
                  className="admin-button secondary"
                  href={adminHref(`/admin/attendance/${liveClass.ref}`)}
                >
                  Attendance
                </Link>
              )}
              <Link
                className="admin-button secondary"
                href={`${adminHref(`/admin/batches/${liveClass.batchRef}`)}?tab=recordings`}
              >
                Recordings
              </Link>
              <Link
                className="admin-button secondary"
                href={`${adminHref(`/admin/batches/${liveClass.batchRef}`)}?tab=sessions&session=${encodeURIComponent(liveClass.ref)}`}
              >
                Batch Live Sessions
              </Link>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
