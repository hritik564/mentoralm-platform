export type SessionSchedule = {
  startsAt: string;
  endsAt: string;
  status: string;
  accessPublished: boolean;
  recordingPublished: boolean;
};

export function sessionCompletionLabel(progress: {
  requiredItems: number;
  completedItems: number;
}) {
  if (
    progress.requiredItems > 0 &&
    progress.completedItems >= progress.requiredItems
  )
    return 'Session complete';
  if (progress.completedItems > 0) return 'In progress';
  return 'Not started';
}

export function sessionScheduleLabels(
  schedules: readonly SessionSchedule[],
  options: { liveFirst?: boolean; now?: Date } = {},
) {
  if (!schedules.length)
    return [
      options.liveFirst
        ? 'Live-first session · schedule not published'
        : 'Session schedule not published',
    ];
  const now = options.now ?? new Date();
  return schedules.map((schedule) => {
    const start = new Date(schedule.startsAt).getTime();
    const end = new Date(schedule.endsAt).getTime();
    const current = now.getTime();
    if (schedule.status === 'HELD' || end <= current)
      return schedule.recordingPublished
        ? 'Class completed · recording available'
        : 'Class completed · recording unavailable';
    if (start <= current && current < end)
      return schedule.accessPublished
        ? 'Live class · join from the class schedule'
        : 'Live class · access is not published';
    return 'Upcoming class';
  });
}
