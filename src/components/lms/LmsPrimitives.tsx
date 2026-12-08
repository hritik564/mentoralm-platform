import type { ReactNode } from 'react';
import { ProductCardHeading } from '@/components/ui/ProductCardHeading';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
export function LmsIcon({ name = 'learn' }: { name?: string }) {
  const paths: Record<string, string> = {
    home: 'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
    learn:
      'M12 5v16M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-4-2-7-1-10 1Z',
    chat: 'M21 11a9 9 0 0 1-9 9H4l-2 2v-11a9 9 0 1 1 19 0Z',
    support: 'M3 14v-3a9 9 0 0 1 18 0v7l-4 3h-5M3 12h4v7H3ZM17 12h4v7h-4Z',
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
      'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8.3l-.1.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1.1 1.7 1.7 0 0 0-1.5 1.1l-.1.2H6l-.1-.2a1.7 1.7 0 0 0-1.7-.9l-.2.1-1.7-2.9.1-.2a1.7 1.7 0 0 0 .1-1.9l-.1-.2v-3.4l.2-.1a1.7 1.7 0 0 0 .9-1.7l-.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.9-.1l.2-.1h3.4l.1.2a1.7 1.7 0 0 0 1.7.9l.2-.1 2.9 1.7-.1.2a1.7 1.7 0 0 0 .1 1.9l.1.2v3.4Z',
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
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.learn} />
    </svg>
  );
}
export function LmsStatusBadge({ status }: { status: string }) {
  const label =
    status === 'NOT_SUBMITTED'
      ? 'Pending'
      : status.replaceAll('_', ' ').toLowerCase();
  const key = status.toUpperCase().replaceAll(' ', '_');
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
