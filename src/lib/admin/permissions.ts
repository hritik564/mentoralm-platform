import type { AdminPermission } from '../../generated/prisma/client';
import { workspacePermissions } from './navigation';
export const adminPermissions = [
  'STUDENTS_MANAGE',
  'BATCHES_MANAGE',
  'ACADEMICS_MANAGE',
  'ATTENDANCE_MANAGE',
  'CERTIFICATES_MANAGE',
  'DISCUSSIONS_MANAGE',
  'SUPPORT_MANAGE',
  'COMMUNICATIONS_MANAGE',
  'REFERRALS_VIEW',
  'USERS_VIEW',
  'AUDIT_VIEW',
  'SETTINGS_VIEW',
  'MARKETPLACE_MANAGE',
  'COMMERCE_VIEW',
  'COMMERCE_MANAGE',
  'DELIVERY_MANAGE',
] as const satisfies readonly AdminPermission[];
export const legacyAdminPermissions: AdminPermission[] = adminPermissions.slice(
  0,
  9,
);
export const operationalPermissions = {
  attendance: 'ATTENDANCE_MANAGE',
  submissions: 'ACADEMICS_MANAGE',
  attempts: 'ACADEMICS_MANAGE',
  certificates: 'CERTIFICATES_MANAGE',
  discussions: 'DISCUSSIONS_MANAGE',
  support: 'SUPPORT_MANAGE',
  communications: 'COMMUNICATIONS_MANAGE',
  referrals: 'REFERRALS_VIEW',
} as const satisfies Record<string, AdminPermission>;
const writes: Record<string, AdminPermission> = Object.fromEntries([
  ...[
    'MarketplaceOfferingCreated',
    'MarketplaceOfferingUpdated',
    'MarketplaceOfferingPublished',
    'MarketplaceOfferingUnpublished',
    'MarketplaceOfferingArchived',
    'MarketplacePageUpdated',
    'MarketplaceSectionCreated',
    'MarketplaceSectionUpdated',
    'MarketplaceSectionReordered',
    'MarketplaceSectionEnabledChanged',
    'MarketplacePageDraftUpdated',
    'MarketplaceSectionDraftCreated',
    'MarketplaceSectionDraftUpdated',
    'MarketplaceSectionDraftReordered',
    'MarketplaceSectionDraftEnabledChanged',
    'MarketplacePagePublished',
  ].map((a) => [a, 'MARKETPLACE_MANAGE']),
  ...[
    'ProgramSaved',
    'CourseSaved',
    'SectionSaved',
    'LearningItemSaved',
    'LearningItemOrdered',
    'SectionOrdered',
    'SectionDeleted',
    'LearningItemDeleted',
    'LessonSaved',
    'LearningResourceSaved',
    'AcademicActivitySaved',
    'AssignmentSaved',
    'QuestionBankSaved',
    'QuestionSaved',
    'AcademicAssetUploadRequested',
    'AcademicAssetAttached',
    'AcademicAssetCleanupPending',
    'AcademicAssetCleanupConfirmed',
    'AcademicAssetDetached',
    'AcademicResponseReviewed',
    'SubmissionFileInspected',
  ].map((a) => [a, 'ACADEMICS_MANAGE']),
  ...[
    'CertificatePolicyIssue',
    'CertificateAdminSUSPEND',
    'CertificateAdminRESTORE',
    'CertificateAdminREVOKE',
  ].map((a) => [a, 'CERTIFICATES_MANAGE']),
  ['BatchSessionCancelled', 'BATCHES_MANAGE'],
  ['DiscussionLockChanged', 'DISCUSSIONS_MANAGE'],
  ['SupportAdminAction', 'SUPPORT_MANAGE'],
]);
export function adminWritePermission(
  action: string,
): AdminPermission | undefined {
  return writes[action];
}
export function adminPathPermission(path: string): AdminPermission | null {
  if (
    path === '/admin/marketplace/orders' ||
    path.startsWith('/admin/marketplace/orders/')
  )
    return 'COMMERCE_VIEW';
  const segment = path.replace(/^\/admin\/?/, '').split('/')[0];
  if (!segment) return null;
  const map: Record<string, AdminPermission> = {
    learning: 'BATCHES_MANAGE',
    students: 'STUDENTS_MANAGE',
    batches: 'BATCHES_MANAGE',
    programs: 'ACADEMICS_MANAGE',
    courses: 'ACADEMICS_MANAGE',
    marketplace: 'MARKETPLACE_MANAGE',
    'question-banks': 'ACADEMICS_MANAGE',
    assessments: 'ACADEMICS_MANAGE',
    assignments: 'ACADEMICS_MANAGE',
    instructors: 'BATCHES_MANAGE',
    users: 'USERS_VIEW',
    audit: 'AUDIT_VIEW',
    settings: 'SETTINGS_VIEW',
    ...operationalPermissions,
  };
  return map[segment] || null;
}

/**
 * Presentation gate for the Admin shell only. The Learning landing page is a
 * permission-filtered index, so any permission represented in that workspace
 * may open it; every data endpoint and mutation still authorizes independently.
 */
export function adminNavigationPathAllowed(
  path: string,
  permissions: readonly AdminPermission[],
) {
  if (path === '/admin/learning')
    return workspacePermissions('learning').some((permission) =>
      permissions.includes(permission),
    );
  const required = adminPathPermission(path);
  return !required || permissions.includes(required);
}
