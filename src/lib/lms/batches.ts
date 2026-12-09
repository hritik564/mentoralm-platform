export interface LmsBatch {
  name: string;
  code: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  membershipStatus: 'ACTIVE' | 'INACTIVE';
  lmsAccessEnabled?: boolean;
  joinedAt?: string;
  leftAt?: string | null;
  startsAt: string | null;
  endsAt: string | null;
  scope: string | null;
  instructors: number;
}

export type BatchEligibilityState =
  | 'ELIGIBLE_NOW'
  | 'MEMBERSHIP_INACTIVE'
  | 'MEMBERSHIP_NOT_STARTED'
  | 'MEMBERSHIP_ENDED'
  | 'BATCH_NOT_ACTIVE'
  | 'LMS_ACCESS_DISABLED'
  | 'BATCH_NOT_STARTED'
  | 'BATCH_ENDED'
  | 'DATES_UNAVAILABLE';

export function batchEligibility(
  batch: LmsBatch,
  now = new Date(),
): { state: BatchEligibilityState; explanation: string } {
  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? null
      : new Intl.DateTimeFormat('en', {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(date);
  };
  const isAfterNow = (value: string | null) => {
    if (!value) return false;
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : time > now.getTime();
  };
  const membershipEnded = (value: string | null) => {
    if (!value) return false;
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : time <= now.getTime();
  };
  const batchEnded = (value: string | null) => {
    if (!value) return false;
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : time < now.getTime();
  };

  if (batch.membershipStatus !== 'ACTIVE')
    return {
      state: 'MEMBERSHIP_INACTIVE',
      explanation: 'Your membership in this Batch is inactive.',
    };
  if (batch.joinedAt) {
    const joinedFuture = isAfterNow(batch.joinedAt);
    if (joinedFuture === null)
      return {
        state: 'DATES_UNAVAILABLE',
        explanation: 'The membership dates could not be verified.',
      };
    if (joinedFuture)
      return {
        state: 'MEMBERSHIP_NOT_STARTED',
        explanation: `Your membership starts on ${formatDate(batch.joinedAt) ?? 'a date that could not be verified'}.`,
      };
  }
  if (batch.leftAt !== undefined) {
    const membershipHasEnded = membershipEnded(batch.leftAt);
    if (membershipHasEnded === null)
      return {
        state: 'DATES_UNAVAILABLE',
        explanation: 'The membership dates could not be verified.',
      };
    if (membershipHasEnded)
      return {
        state: 'MEMBERSHIP_ENDED',
        explanation: `Your membership ended on ${formatDate(batch.leftAt!) ?? 'a date that could not be verified'}.`,
      };
  }
  if (batch.status !== 'ACTIVE')
    return {
      state: 'BATCH_NOT_ACTIVE',
      explanation: `This Batch is ${batch.status.toLowerCase()}.`,
    };
  if (batch.lmsAccessEnabled === false)
    return {
      state: 'LMS_ACCESS_DISABLED',
      explanation: 'LMS access is not enabled for this Batch.',
    };
  const batchNotStarted = isAfterNow(batch.startsAt);
  if (batchNotStarted === null)
    return {
      state: 'DATES_UNAVAILABLE',
      explanation: 'The Batch dates could not be verified.',
    };
  if (batchNotStarted)
    return {
      state: 'BATCH_NOT_STARTED',
      explanation: `This Batch starts on ${formatDate(batch.startsAt!) ?? 'a date that could not be verified'}.`,
    };
  const batchHasEnded = batchEnded(batch.endsAt);
  if (batchHasEnded === null)
    return {
      state: 'DATES_UNAVAILABLE',
      explanation: 'The Batch dates could not be verified.',
    };
  if (batchHasEnded)
    return {
      state: 'BATCH_ENDED',
      explanation: `This Batch ended on ${formatDate(batch.endsAt!) ?? 'a date that could not be verified'}.`,
    };
  return {
    state: 'ELIGIBLE_NOW',
    explanation: 'Your membership currently qualifies for this Batch.',
  };
}

export function currentBatchMessage(
  batches: readonly LmsBatch[],
  now = new Date(),
): string {
  if (!batches.length) return 'No Batch membership is linked to this account.';
  const reason = batches.find(
    (batch) => batchEligibility(batch, now).state !== 'ELIGIBLE_NOW',
  );
  return reason
    ? `No linked Batch currently qualifies for active delivery. “${reason.name}”: ${batchEligibility(reason, now).explanation}`
    : 'No linked Batch currently qualifies for active delivery.';
}

/** Current delivery follows the same membership, Batch, LMS and date gates as entitlement. */
export function currentBatch(
  batches: readonly LmsBatch[],
  now = new Date(),
): LmsBatch | null {
  return (
    batches
      .filter((batch) => batchEligibility(batch, now).state === 'ELIGIBLE_NOW')
      .sort(
        (a, b) =>
          (b.startsAt ? Date.parse(b.startsAt) : -Infinity) -
            (a.startsAt ? Date.parse(a.startsAt) : -Infinity) ||
          a.code.localeCompare(b.code),
      )[0] || null
  );
}
