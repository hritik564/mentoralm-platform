import { schoolFixture } from './school-batches';
import { RegistrationAdmin } from '../../src/lib/school-registration/admin';
import { SchoolRegistration } from '../../src/lib/school-registration/student';
import { NOTICE_VERSION } from '../../src/lib/school-registration/policy';
import { adminId } from '../../src/lib/admin/handles';
import { randomUUID } from 'node:crypto';
export const acknowledgement = {
  acknowledged: true,
  noticeVersion: NOTICE_VERSION,
};
export async function registrationFixture() {
  const f = await schoolFixture(),
    { db } = f;
  // Fixture setup only: production publication still uses canonical validators.
  await db.course.update({
    where: { id: f.course },
    data: { published: true },
  });
  const batch = await f.repo.save(f.course, null, {
    schoolName: 'Kishan Public School',
    name: 'School Batch A',
    code: 'REG-SCHOOL-A',
    timezone: 'Asia/Kolkata',
    localStart: '2026-01-01T08:00',
    localEnd: '2031-12-31T18:00',
    status: 'ACTIVE',
    revision: null,
    instructorIds: [],
  });
  const student = await db.user.create({
    data: { clerkUserId: 'school_registration_student' },
  });
  const now = () => new Date('2030-01-01T10:00Z'),
    admin = new RegistrationAdmin(db, f.admin.id, now),
    registration = new SchoolRegistration(db, now);
  const expiresAt = '2030-01-15T10:00:00.000Z';
  async function invite(maximum = 30) {
    return admin.issue(f.course, batch, {
      expiresAt,
      maximum,
      sponsorshipId: null,
    });
  }
  async function sponsor(maximum = 30) {
    return adminId(
      'school-sponsor',
      await admin.sponsor(f.course, batch, {
        reference: 'APPROVAL_' + randomUUID(),
        verified: true,
        maximum,
        expiresAt,
      }),
    );
  }
  async function application(browser: string) {
    return db.schoolRegistrationApplication.findUniqueOrThrow({
      where: {
        browserDigest: (
          await import('../../src/lib/school-registration/core')
        ).digest('browser', browser),
      },
    });
  }
  async function verify(browser: string) {
    const a = await application(browser);
    await admin.review(f.course, batch, a.id, {
      action: 'VERIFY_CONSENT',
      revision: a.revision,
      reference: 'CONSENT_' + randomUUID(),
      kind: 'GUARDIAN',
      verified: true,
    });
  }
  async function submit(
    browser: string,
    userId: string,
    input: unknown = acknowledgement,
  ) {
    await registration.claim(browser, userId);
    return registration.submit(browser, userId, input);
  }
  return {
    ...f,
    batch,
    student,
    now,
    registrationAdmin: admin,
    registration,
    invite,
    sponsor,
    application,
    verify,
    submit,
    expiresAt,
  };
}
