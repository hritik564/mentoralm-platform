type SessionStateInput = {
  schedules?: { status: string }[];
  progress: { requiredItems: number; completedItems: number };
};

/** A session is complete from published schedule/coursework evidence, never recording availability. */
export function sessionState({ schedules, progress }: SessionStateInput) {
  if (schedules?.length) {
    return schedules.every((schedule) => schedule.status === 'HELD')
      ? 'COMPLETED'
      : 'UPCOMING';
  }
  if (
    progress.requiredItems > 0 &&
    progress.completedItems === progress.requiredItems
  )
    return 'COMPLETED';
  return 'UNSCHEDULED';
}
