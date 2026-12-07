export type MutationPolicy =
  | 'school-registration-anonymous'
  | 'school-registration-invitation'
  | 'school-registration'
  | 'commerce-payment'
  | 'marketplace-start'
  | 'marketplace-onboarding'
  | 'marketplace-anonymous'
  | 'learning'
  | 'academic'
  | 'upload'
  | 'discussion'
  | 'support'
  | 'referral'
  | 'communication'
  | 'batch-registration';
export const limits: Record<MutationPolicy, number> = {
  // High shared circuit breaker; invitation-specific buckets isolate tenants below.
  'school-registration-anonymous': 12000,
  'school-registration-invitation': 60,
  'school-registration': 20,
  'marketplace-start': 20,
  'marketplace-onboarding': 60,
  'marketplace-anonymous': 12000,
  'commerce-payment': 20,
  learning: 120,
  academic: 120,
  upload: 10,
  discussion: 20,
  support: 10,
  referral: 10,
  communication: 5,
  'batch-registration': 10,
};
