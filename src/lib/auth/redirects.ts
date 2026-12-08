import {
  deploymentOrigins,
  lmsHref,
  lmsInternalPath,
} from '../platform/domains';
const destinations = new Set([
  '/school-registration',
  '/dashboard',
  '/dashboard/courses',
  '/dashboard/programs',
  '/dashboard/resources',
  '/dashboard/support',
  '/dashboard/referral',
  '/dashboard/profile',
  '/learn',
  '/learn/lectures',
  '/learn/schedule',
  '/learn/assignments',
  '/learn/assessments',
  '/learn/progress',
  '/learn/more',
  '/learn/resources',
  '/learn/discussions',
  '/learn/chat',
  '/learn/attendance',
  '/learn/certificates',
  '/learn/support',
  '/learn/profile',
]);

/** Approved internal routes only; never follow arbitrary provider/query redirects. */
export function dashboardDestination(value: unknown): string {
  const origins = deploymentOrigins();
  if (
    typeof value === 'string' &&
    origins.lms &&
    value.startsWith(`${origins.lms}/`)
  ) {
    const url = new URL(value);
    if (
      url.origin === origins.lms &&
      !url.search &&
      !url.hash &&
      lmsInternalPath(url.pathname) &&
      value === lmsHref(url.pathname, origins)
    )
      return value;
  }
  return typeof value === 'string' &&
    (destinations.has(value) ||
      (/^\/(?:enroll|checkout|orders)\/[A-Za-z0-9_-]{43}$/.test(value) &&
        value === value.trim()) ||
      /^\/learn\/discussions\/[a-zA-Z0-9_-]{1,100}$/.test(value) ||
      /^\/learn\/support\/[a-zA-Z0-9_-]{1,100}$/.test(value) ||
      /^\/learn\/certificates\/[a-zA-Z0-9_-]{1,100}$/.test(value) ||
      /^\/learn\/courses\/[a-zA-Z0-9_-]{1,100}(?:\/(?:sessions|lessons|activities|assignments)\/[a-zA-Z0-9_-]{1,100})?$/.test(
        value,
      ))
    ? value.startsWith('/learn')
      ? lmsHref(value, origins)
      : value
    : '/dashboard';
}

/** Public website account entry defaults to the student learning home. */
export function publicAuthDestination(value: unknown): string {
  return dashboardDestination(value) === '/dashboard' &&
    (value === undefined ||
      typeof value !== 'string' ||
      !destinations.has(value))
    ? lmsHref('/learn')
    : dashboardDestination(value);
}
