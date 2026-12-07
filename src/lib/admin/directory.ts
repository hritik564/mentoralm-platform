import 'server-only';
import { clerkClient } from '@clerk/nextjs/server';
import { StudentError } from '../student/errors';
export interface Identity {
  name: string;
  email: string;
  emailVerified?: boolean;
  phone: string | null;
  status: 'Active' | 'Locked';
}
export interface Directory {
  search: (query: string) => Promise<string[]>;
  lookup: (ids: string[]) => Promise<Map<string, Identity>>;
  matchVerifiedEmails?: (emails: string[]) => Promise<
    Map<
      string,
      {
        clerkUserId: string;
        email: string;
        verified: boolean;
        active: boolean;
      }
    >
  >;
}
export const clerkDirectory: Directory = {
  async search(query) {
    const result = await (
      await clerkClient()
    ).users.getUserList({ query, limit: 100 });
    if (result.totalCount > 100) throw new StudentError('INVALID_INPUT');
    return result.data.map((u) => u.id);
  },
  async lookup(ids) {
    if (!ids.length) return new Map();
    if (ids.length > 100) throw new StudentError('INVALID_INPUT');
    const result = await (
      await clerkClient()
    ).users.getUserList({ userId: ids, limit: 100 });
    return new Map(
      result.data.map((u) => [
        u.id,
        {
          name: u.fullName || u.username || 'Student',
          email:
            u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)
              ?.emailAddress || '',
          emailVerified:
            u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)
              ?.verification?.status === 'verified',
          phone:
            u.phoneNumbers.find((p) => p.id === u.primaryPhoneNumberId)
              ?.phoneNumber || null,
          status: u.banned || u.locked ? 'Locked' : 'Active',
        },
      ]),
    );
  },
  async matchVerifiedEmails(emails) {
    const normalized = [
      ...new Set(emails.map((value) => value.trim().toLowerCase())),
    ];
    if (normalized.length > 100) throw new StudentError('INVALID_INPUT');
    if (!normalized.length) return new Map();
    const result = await (
      await clerkClient()
    ).users.getUserList({ emailAddress: normalized, limit: 100 });
    const resolved = new Map<
      string,
      { clerkUserId: string; email: string; verified: boolean; active: boolean }
    >();
    for (const user of result.data) {
      const primary = user.emailAddresses.find(
        (email) => email.id === user.primaryEmailAddressId,
      );
      if (!primary) continue;
      const email = primary.emailAddress.trim().toLowerCase();
      if (!normalized.includes(email)) continue;
      resolved.set(email, {
        clerkUserId: user.id,
        email,
        verified: primary.verification?.status === 'verified',
        active: !user.banned && !user.locked,
      });
    }
    return resolved;
  },
};
