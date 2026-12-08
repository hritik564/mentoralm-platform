export type AvailabilityState =
  'AVAILABLE' | 'PENDING' | 'OVERDUE' | 'NOT_STARTED';

export function phase1Availability(
  completedAt: Date | null,
  available: boolean,
  now = new Date(),
) {
  const dueAt = completedAt
    ? new Date(completedAt.getTime() + 24 * 60 * 60 * 1000)
    : null;
  const state: AvailabilityState = available
    ? 'AVAILABLE'
    : !dueAt
      ? 'NOT_STARTED'
      : now >= dueAt
        ? 'OVERDUE'
        : 'PENDING';
  return { state, dueAt: dueAt?.toISOString() || null };
}
