/** New guided classes only. Existing external-target policy is unchanged. */
export function webinarUrl(value: string): string {
  const u = new URL(value);
  if (
    u.protocol !== 'https:' ||
    u.hostname !== 'webinar.gg' ||
    u.port ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname.includes('//') ||
    value !== u.href ||
    !/^\/[A-Za-z0-9/_-]{1,200}$/.test(u.pathname) ||
    /(?:^|\/)(?:redirect|out|go|url)(?:\/|$)/i.test(u.pathname)
  )
    throw Error(
      'Use an HTTPS webinar.gg meeting path without redirects, query parameters or fragments.',
    );
  return u.href;
}
export function localTime(instant: Date | string, timezone: string) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const part = (type: string) => p.find((x) => x.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
/** Reject ambiguous/nonexistent DST times instead of guessing an offset. */
export function zonedInstant(value: string, timezone: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || timezone.length > 100)
    throw Error('Invalid local date/time.');
  const base = Date.parse(value + 'Z');
  if (!Number.isFinite(base)) throw Error('Invalid date.');
  const matches: Date[] = [];
  for (let offset = -14 * 60; offset <= 14 * 60; offset += 15) {
    const candidate = new Date(base - offset * 60000);
    if (localTime(candidate, timezone) === value) matches.push(candidate);
  }
  if (matches.length !== 1)
    throw Error(
      'This local time is ambiguous or does not exist; choose an unambiguous time.',
    );
  return matches[0];
}
export function joinWindow(starts: Date, ends: Date, now: Date, minutes = 15) {
  return now.getTime() >= starts.getTime() - minutes * 60000 && now < ends;
}
export function configuredJoinMinutes() {
  const raw = process.env.LMS_LIVE_JOIN_EARLY_MINUTES;
  if (raw === undefined || raw === '') return 15;
  if (!/^\d{1,3}$/.test(raw) || Number(raw) > 120)
    throw Error('Invalid live join window configuration.');
  return Number(raw);
}
