import type { ReactNode } from 'react';
import { ProductCardHeading } from '@/components/ui/ProductCardHeading';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
export function LmsIcon({ name = 'learn' }: { name?: string }) {
  const paths: Record<string, string> = {
    home: 'm3 10 9-7 9 7M5 9v11h14V9M9 20v-6h6v6',
    learn:
      'M12 7v14M3 5.5A2.5 2.5 0 0 1 5.5 3H12v18H5.5A2.5 2.5 0 0 0 3 23ZM21 5.5A2.5 2.5 0 0 0 18.5 3H12v18h6.5a2.5 2.5 0 0 1 2.5 2Z',
    chat: 'M21 11a9 9 0 0 1-9 9H4l-2 2v-11a9 9 0 1 1 19 0Z',
    support:
      'M3 14v-3a9 9 0 0 1 18 0v4a4 4 0 0 1-4 4h-2M3 13h4v7H5a2 2 0 0 1-2-2ZM17 13h4v5a2 2 0 0 1-2 2h-2Z',
    lesson: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM10 7l7 5-7 5Z',
    assignment: 'M5 3h14v18H5ZM9 7h6M9 11h6M9 15h4',
    video:
      'M4 6h11a2 2 0 0 1 2 2v2l4-3v10l-4-3v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
    resource: 'M3 6h7l2 3h9v12H3ZM3 6V3h7l2 3h9v3',
    attendance: 'M3 5h18v16H3ZM7 2v6M17 2v6M3 10h18M7 14h3M14 14h3M7 18h3',
    certificate:
      'M12 2l3 3 4 1v5l-3 4-4 2-4-2-3-4V6l4-1ZM8 16l-1 6 5-3 5 3-1-6',
    quiz: 'M9 8a3 3 0 1 1 5 2l-2 2v2M12 18h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
    search: 'M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
    calendar:
      'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2ZM8 14h3M8 17h3M15 14h1',
    help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M3.5 8H7M17 8h3.5M3.5 16H7M17 16h3.5',
    more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    notification: 'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4',
    settings:
      'M12.22 2h-.44a2 2 0 0 0-2 1.72l-.14.96a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.8-.46a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.8.46a2 2 0 0 1 1 1.73v.5a2 2 0 0 1-1 1.73l-.8.46a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.8-.46a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73l.14.96A2 2 0 0 0 11.78 22h.44a2 2 0 0 0 2-1.72l.14-.96a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.8.46a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.8-.46a2 2 0 0 1-1-1.73v-.5a2 2 0 0 1 1-1.73l.8-.46a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.8.46a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73l-.14-.96A2 2 0 0 0 12.22 2Z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    user: 'M20 21a8 8 0 0 0-16 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    logout: 'M10 17l5-5-5-5M15 12H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7',
    security: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11ZM9 12l2 2 4-5',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.learn} />
    </svg>
  );
}
export function LmsStatusBadge({ status }: { status: string }) {
  const key = status.toUpperCase().replaceAll(' ', '_');
  const labels: Record<string, string> = {
    NOT_SUBMITTED: 'Pending',
    ELIGIBLE_NOW: 'Eligible now',
    MEMBERSHIP_INACTIVE: 'Inactive membership',
    MEMBERSHIP_NOT_STARTED: 'Membership not started',
    MEMBERSHIP_ENDED: 'Membership ended',
    BATCH_NOT_ACTIVE: 'Batch not active',
    LMS_ACCESS_DISABLED: 'LMS access disabled',
    BATCH_NOT_STARTED: 'Batch not started',
    BATCH_ENDED: 'Batch ended',
    DATES_UNAVAILABLE: 'Dates unavailable',
    ACTIVE: 'Active',
    PLANNED: 'Planned',
    COMPLETED: 'Completed',
    ARCHIVED: 'Archived',
  };
  const label = labels[key] || status.replaceAll('_', ' ').toLowerCase();
  const tones: Record<string, string> = {
    COMPLETED: 'success',
    SUBMITTED: 'success',
    ACCEPTED: 'success',
    PRESENT: 'success',
    ACTIVE: 'success',
    PASSED: 'success',
    ABSENT: 'danger',
    REVOKED: 'danger',
    CHANGES_REQUESTED: 'danger',
    NOT_PASSED: 'danger',
    PENDING: 'warning',
    NOT_SUBMITTED: 'warning',
    LATE: 'warning',
    UNDER_REVIEW: 'warning',
    SUSPENDED: 'warning',
    UPCOMING: 'warning',
    IN_PROGRESS: 'warning',
    ELIGIBLE_NOW: 'success',
    MEMBERSHIP_INACTIVE: 'danger',
    MEMBERSHIP_NOT_STARTED: 'warning',
    MEMBERSHIP_ENDED: 'neutral',
    BATCH_NOT_ACTIVE: 'warning',
    LMS_ACCESS_DISABLED: 'warning',
    BATCH_NOT_STARTED: 'warning',
    BATCH_ENDED: 'neutral',
    DATES_UNAVAILABLE: 'danger',
    PLANNED: 'warning',
    ARCHIVED: 'neutral',
  };
  const tone = tones[key] || 'neutral';
  return <span className={`lms-status lms-status--${tone}`}>{label}</span>;
}
export function LmsPageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="lms-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}
export function LmsSectionCard({
  title,
  icon,
  action,
  children,
  className = '',
  id,
}: {
  title: string;
  icon?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`lms-panel ${className}`}>
      <ProductCardHeading
        className="lms-card-header"
        title={title}
        icon={
          icon ? (
            <ProductIconTile size="small">
              <LmsIcon name={icon} />
            </ProductIconTile>
          ) : undefined
        }
        action={action}
      />
      {children}
    </section>
  );
}
export function LmsEmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="lms-empty">
      <LmsIcon />
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {children}
    </div>
  );
}
