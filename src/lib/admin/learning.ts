/** Convert a calendar date in an IANA timezone to its exact UTC instant. */
function zonedMidnightUtc(
  date: { year: number; month: number; day: number },
  timezone: string,
) {
  const target = Date.UTC(date.year, date.month - 1, date.day);
  let guess = target;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(guess))
        .map((part) => [part.type, part.value]),
    );
    const represented = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const correction = target - represented;
    guess += correction;
    if (correction === 0) break;
  }
  return new Date(guess);
}

export function localDayRange(now: Date, timezone: string) {
  let date: { year: number; month: number; day: number };
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(now)
        .map((part) => [part.type, part.value]),
    );
    date = {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
    };
  } catch {
    const utc = now.toISOString().slice(0, 10).split('-').map(Number);
    date = { year: utc[0], month: utc[1], day: utc[2] };
    timezone = 'UTC';
  }
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return {
    start: zonedMidnightUtc(date, timezone),
    end: zonedMidnightUtc(
      {
        year: next.getUTCFullYear(),
        month: next.getUTCMonth() + 1,
        day: next.getUTCDate(),
      },
      timezone,
    ),
  };
}

/** Presentation grouping uses the Batch's local calendar day and persisted status. */
export type SessionTime = {
  starts: string;
  ends: string;
  timezone?: string;
  status?: 'SCHEDULED' | 'HELD' | 'CANCELLED';
};
export function learningSessionGroup(
  session: SessionTime,
  now: Date,
): 'Today' | 'Upcoming' | 'Past' {
  const starts = Date.parse(session.starts);
  if (session.status === 'HELD' || session.status === 'CANCELLED')
    return 'Past';
  const { start, end } = localDayRange(now, session.timezone || 'UTC');
  if (starts >= start.getTime() && starts < end.getTime()) return 'Today';
  return starts >= end.getTime() ? 'Upcoming' : 'Past';
}
export function learningRecordingGroup(
  recording: { status: string; cleanupPending: boolean } | null,
): 'Needs Publishing' | 'Published' | 'Processing / Unavailable' {
  if (!recording || recording.cleanupPending) return 'Processing / Unavailable';
  if (recording.status === 'READY') return 'Needs Publishing';
  if (recording.status === 'PUBLISHED') return 'Published';
  return 'Processing / Unavailable';
}
