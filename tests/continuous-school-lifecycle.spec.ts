import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { createClerkClient } from '@clerk/backend';
import { loadEnvConfig } from '@next/env';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomUUID,
} from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { signInTestAccount } from './helpers/clerk-session';

const stagingE2E = process.env.STAGING_E2E === '1';
if (!stagingE2E) loadEnvConfig(process.cwd(), true);

type HttpResult = { status: number; body: Record<string, unknown> };
type HttpLog = { method: string; path: string; status: number; actor: string };
const safePath = (path: string) =>
  path
    .replace(/[A-Za-z0-9_-]{35,}/g, ':ref')
    .replace(/\/(cm[a-z0-9]{20,})/g, '/:id')
    .replace(/([?&](?:course|item)=)[^&]+/g, '$1:id')
    .replace(/(q=)[^&]+/g, '$1:synthetic');

// Reproduce the opaque routing-reference format without importing the
// server-only module into Playwright's Node test worker. Requests still go
// through the real HTTP route, which validates and resolves each reference.
function localHandle(kind: string, id: string) {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) throw new Error('Clerk Development is required.');
  const key = createHash('sha256')
    .update(`mentoralm-admin-handles:${secret}`)
    .digest();
  const iv = createHmac(
    'sha256',
    createHmac('sha256', key).update('nonce-key').digest(),
  )
    .update(`routing-nonce:${kind}:${id}`)
    .digest()
    .subarray(0, 12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(`${kind}:${id}`, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
    'base64url',
  );
}

function localId(kind: string, value: string) {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret || !/^[a-zA-Z0-9_-]{35,500}$/.test(value))
    throw new Error('Invalid synthetic route reference.');
  const key = createHash('sha256')
    .update(`mentoralm-admin-handles:${secret}`)
    .digest();
  const buffer = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, buffer.subarray(0, 12));
  decipher.setAuthTag(buffer.subarray(12, 28));
  const plain = Buffer.concat([
    decipher.update(buffer.subarray(28)),
    decipher.final(),
  ]).toString();
  if (!plain.startsWith(`${kind}:`))
    throw new Error('Unexpected synthetic route reference kind.');
  return plain.slice(kind.length + 1);
}

test('continuous synthetic school lifecycle through real local HTTP routes', async ({
  browser,
  baseURL,
}) => {
  if (!process.env.CLERK_SECRET_KEY?.startsWith('sk_test_'))
    throw new Error('Clerk Development is required.');
  if (
    stagingE2E
      ? !process.env.STAGING_DATABASE_URL ||
        !/^mentoralm_staging$/.test(process.env.STAGING_DATABASE_NAME || '')
      : !/^d4_[a-f0-9]{24}$/.test(process.env.D4_TEST_SCHEMA || '')
  )
    throw new Error(
      'An explicitly isolated staging database or fresh Test schema is required.',
    );
  const origin = baseURL!;
  const localTestDatabase = stagingE2E
    ? null
    : await import('./helpers/d4-database').then((helper) =>
        helper.testDatabaseUrl(),
      );
  const databaseUrl = stagingE2E
    ? process.env.STAGING_DATABASE_URL!
    : localTestDatabase!;
  const db = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: databaseUrl },
      { schema: stagingE2E ? 'public' : process.env.D4_TEST_SCHEMA! },
    ),
  });
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const trace: HttpLog[] = [];
  const clerkUsers: string[] = [];
  const contexts: BrowserContext[] = [];
  const suffix = randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase();

  async function identity(
    role: 'ADMIN' | 'INSTRUCTOR' | 'STUDENT',
  ): Promise<{ id: string; actorId?: string }> {
    const user = await clerk.users.createUser({
      emailAddress: [
        `lifecycle-${suffix}-${role.toLowerCase()}-${randomUUID().slice(0, 8)}+clerk_test@example.com`,
      ],
      firstName: `Synthetic ${role}`,
      lastName: 'Lifecycle',
      skipPasswordRequirement: true,
    });
    clerkUsers.push(user.id);
    if (role === 'STUDENT') return { id: user.id };
    const row = await db.user.create({
      data: {
        clerkUserId: user.id,
        role,
        ...(role === 'ADMIN'
          ? {
              adminAuthorization: {
                create: {
                  permissions: [
                    'ACADEMICS_MANAGE',
                    'BATCHES_MANAGE',
                    'STUDENTS_MANAGE',
                    'MARKETPLACE_MANAGE',
                  ],
                },
              },
            }
          : {}),
      },
    });
    return { id: user.id, actorId: row.id };
  }

  async function session(userId: string, actor: string, path = '/') {
    const context = await browser.newContext(
      stagingE2E
        ? { storageState: process.env.STAGING_ACCESS_STORAGE_STATE! }
        : {},
    );
    contexts.push(context);
    const page = await context.newPage();
    const home = await page.goto('/');
    const homeStatus = home?.status() ?? 0;
    trace.push({ method: 'GET', path: '/', status: homeStatus, actor });
    console.log(`LIFECYCLE_HTTP GET / ${homeStatus} ${actor}`);
    await signInTestAccount(page, userId);
    if (path !== '/') {
      const target = await page.goto(path);
      const status = target?.status() ?? 0;
      trace.push({ method: 'GET', path, status, actor });
      console.log(`LIFECYCLE_HTTP GET ${safePath(path)} ${status} ${actor}`);
    }
    return page;
  }

  async function http(
    page: Page,
    actor: string,
    method: string,
    path: string,
    body?: unknown,
    expected?: number,
  ): Promise<HttpResult> {
    const response = await page.request.fetch(path, {
      method,
      ...(body === undefined ? {} : { data: body }),
      headers: method === 'GET' ? undefined : { origin },
      maxRedirects: 0,
    });
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      const decoded: unknown = text ? JSON.parse(text) : {};
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded))
        parsed = decoded as Record<string, unknown>;
    } catch {
      // Keep the empty object for a non-JSON response.
    }
    trace.push({ method, path, status: response.status(), actor });
    console.log(
      `LIFECYCLE_HTTP ${method} ${safePath(path)} ${response.status()} ${actor}`,
    );
    if (expected !== undefined)
      expect(response.status(), `${method} ${safePath(path)}`).toBe(expected);
    return { status: response.status(), body: parsed };
  }

  async function multipart(
    page: Page,
    actor: string,
    path: string,
    fields: Record<
      string,
      string | { name: string; mimeType: string; buffer: Buffer }
    >,
    expected = 200,
  ) {
    const response = await page.request.post(path, {
      multipart: fields,
      headers: { origin },
      maxRedirects: 0,
    });
    const text = await response.text();
    trace.push({ method: 'POST', path, status: response.status(), actor });
    console.log(
      `LIFECYCLE_HTTP POST ${safePath(path)} ${response.status()} ${actor}`,
    );
    expect(response.status(), `POST ${safePath(path)}`).toBe(expected);
    return text ? JSON.parse(text) : null;
  }

  async function recordedPage(
    page: Page,
    actor: string,
    path: string,
    expected = 200,
  ) {
    const response = await page.goto(path);
    const status = response?.status() ?? 0;
    trace.push({ method: 'GET', path, status, actor });
    console.log(`LIFECYCLE_HTTP GET ${safePath(path)} ${status} ${actor}`);
    expect(status, `GET ${safePath(path)}`).toBe(expected);
  }

  try {
    const admin = await identity('ADMIN');
    const instructor = await identity('INSTRUCTOR');
    const studentA = await identity('STUDENT');
    const studentB = await identity('STUDENT');
    const adminPage = await session(admin.id, 'admin', '/admin-auth/sign-in');

    const anonymousContext = await browser.newContext({
      baseURL: origin,
      ...(stagingE2E
        ? { storageState: process.env.STAGING_ACCESS_STORAGE_STATE! }
        : {}),
    });
    const anonymous = await anonymousContext.newPage();
    try {
      const home = await anonymous.goto('/');
      trace.push({
        method: 'GET',
        path: '/',
        status: home?.status() ?? 0,
        actor: 'anonymous',
      });
      console.log(`LIFECYCLE_HTTP GET / ${home?.status() ?? 0} anonymous`);
      const denied = await http(
        anonymous,
        'anonymous',
        'GET',
        '/api/admin/overview',
        undefined,
        401,
      );
      expect(denied.status).toBe(401);
    } finally {
      await anonymousContext.close();
    }

    const overview = await http(
      adminPage,
      'admin',
      'GET',
      '/api/admin/overview',
      undefined,
      200,
    );
    expect(overview.body).toBeTruthy();

    const program = await http(
      adminPage,
      'admin',
      'POST',
      '/api/admin/academic/programs',
      {
        title: `Synthetic School Program ${suffix}`,
      },
      200,
    );
    const programRef = program.body.ref as string;
    const course = await http(
      adminPage,
      'admin',
      'POST',
      '/api/admin/academic/courses',
      {
        title: `Synthetic School Course ${suffix}`,
        description: 'Isolated lifecycle verification course.',
        programId: programRef,
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Synthetic school course',
        publicPath: '/#programs',
        published: false,
        academicCompletionEnabled: false,
        certificateEnabled: false,
        requiredAttendancePercent: null,
      },
      200,
    );
    const courseRef = course.body.ref as string;
    const courseId = localId('course', courseRef);

    const section = await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/academic/courses/${courseRef}/sections`,
      {
        title: 'Foundations and delivery',
        description: 'Synthetic curriculum for route-level verification.',
        objectives: ['Read course resources', 'Submit assignment work'],
        published: false,
      },
      200,
    );
    const sectionRef = section.body.ref as string;
    async function createItem(
      title: string,
      type: 'RESOURCE' | 'ASSIGNMENT' | 'LIVE_SESSION',
    ) {
      const response = await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}/items`,
        {
          title,
          type,
          required: true,
          published: false,
        },
        200,
      );
      return response.body.ref as string;
    }
    const resourceRef = await createItem('Private course PDF', 'RESOURCE');
    const assignmentRef = await createItem(
      'First written assignment',
      'ASSIGNMENT',
    );
    const insideLiveRef = await createItem(
      'Live class inside join window',
      'LIVE_SESSION',
    );
    const outsideLiveRef = await createItem(
      'Live class before join window',
      'LIVE_SESSION',
    );
    const resourceId = localId('item', resourceRef);
    const assignmentId = localId('item', assignmentRef);

    const pdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
    );
    await multipart(
      adminPage,
      'admin',
      `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}/items/${resourceRef}/media`,
      {
        file: {
          name: 'synthetic-course-resource.pdf',
          mimeType: 'application/pdf',
          buffer: pdf,
        },
      },
    );
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}/items/${resourceRef}/resource`,
      {
        description: 'Private synthetic PDF resource.',
        downloadAllowed: true,
      },
      200,
    );
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}/items/${assignmentRef}/assignment`,
      {
        instructions: 'Submit a short synthetic response.',
        dueAt: null,
        allowedKinds: ['TEXT'],
        maxFiles: 0,
        maxFileBytes: 1024,
        requiresAcceptance: false,
        allowResubmission: true,
      },
      200,
    );

    for (const itemRef of [
      resourceRef,
      assignmentRef,
      insideLiveRef,
      outsideLiveRef,
    ])
      await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}/items/${itemRef}`,
        {
          title:
            itemRef === resourceRef
              ? 'Private course PDF'
              : itemRef === assignmentRef
                ? 'First written assignment'
                : itemRef === insideLiveRef
                  ? 'Live class inside join window'
                  : 'Live class before join window',
          type:
            itemRef === resourceRef
              ? 'RESOURCE'
              : itemRef === assignmentRef
                ? 'ASSIGNMENT'
                : 'LIVE_SESSION',
          required: true,
          published: true,
        },
        200,
      );
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/academic/courses/${courseRef}/sections/${sectionRef}`,
      {
        title: 'Foundations and delivery',
        description: 'Synthetic curriculum for route-level verification.',
        objectives: ['Read course resources', 'Submit assignment work'],
        published: true,
      },
      200,
    );
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/academic/courses/${courseRef}`,
      {
        title: `Synthetic School Course ${suffix}`,
        description: 'Isolated lifecycle verification course.',
        programId: programRef,
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Synthetic school course',
        publicPath: '/#programs',
        published: true,
        academicCompletionEnabled: false,
        certificateEnabled: false,
        requiredAttendancePercent: null,
      },
      200,
    );

    if (!instructor.actorId)
      throw new Error('Instructor fixture was not persisted.');
    const instructorId = instructor.actorId;
    const instructorRef = localHandle('instructor', instructorId);
    const batchBase = {
      schoolName: 'Synthetic School',
      status: 'ACTIVE',
      timezone: 'Asia/Kolkata',
      localStart: '2026-01-01T00:00',
      localEnd: '2027-12-31T23:59',
      revision: null,
      instructorRefs: [instructorRef],
    };
    const batchA = await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/school-batches/${courseRef}`,
      {
        ...batchBase,
        name: `Synthetic Batch A ${suffix}`,
        code: `LIFECYCLE-${suffix}-A`,
      },
      200,
    );
    const batchB = await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/school-batches/${courseRef}`,
      {
        ...batchBase,
        name: `Synthetic Batch B ${suffix}`,
        code: `LIFECYCLE-${suffix}-B`,
      },
      200,
    );
    const batchARef = batchA.body.ref as string;
    const batchBRef = batchB.body.ref as string;
    const batchAId = localId('batch', batchARef);
    const batchBId = localId('batch', batchBRef);
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/batches/${batchARef}/access`,
      { value: true },
      200,
    );
    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/batches/${batchBRef}/access`,
      { value: true },
      200,
    );

    const expiry = new Date(Date.now() + 7 * 86400000).toISOString();
    async function sponsorAndInvite(batchRef: string, suffixPart: string) {
      const sponsor = await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/school-registration/${courseRef}/${batchRef}/sponsors`,
        {
          reference: `SYNTHETIC-SPONSOR-${suffix}-${suffixPart}`,
          verified: true,
          maximum: 5,
          expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
        },
        200,
      );
      const invitation = await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/school-registration/${courseRef}/${batchRef}/invitations`,
        {
          expiresAt: expiry,
          maximum: 5,
          sponsorshipRef: sponsor.body.ref,
        },
        200,
      );
      const invitationUrl = invitation.body.url as string;
      expect(invitationUrl).toContain('/school-invite#invite=');
      return {
        sponsorRef: sponsor.body.ref as string,
        token: new URL(invitationUrl).hash.slice('#invite='.length),
      };
    }
    const issuedA = await sponsorAndInvite(batchARef, 'A');
    const issuedB = await sponsorAndInvite(batchBRef, 'B');

    async function registerStudent(
      identityUserId: string,
      label: string,
      token: string,
      batchRef: string,
      sponsorRef: string,
    ) {
      const page = await session(identityUserId, label, '/school-registration');
      const exchange = await http(
        page,
        label,
        'POST',
        '/api/school-registration/exchange',
        { token },
        200,
      );
      expect(exchange.body.ready).toBe(true);
      const statusPath = '/api/school-registration/status';
      const beforeClaim = await http(
        page,
        label,
        'GET',
        statusPath,
        undefined,
        200,
      );
      expect(beforeClaim.body.canClaim).toBe(true);
      await http(
        page,
        label,
        'POST',
        '/api/school-registration/claim',
        {},
        200,
      );
      const claimed = await http(
        page,
        label,
        'GET',
        statusPath,
        undefined,
        200,
      );
      await http(
        page,
        label,
        'POST',
        '/api/school-registration/submit',
        {
          acknowledged: true,
          noticeVersion: claimed.body.noticeVersion,
        },
        200,
      );
      const applications = await http(
        adminPage,
        'admin',
        'GET',
        `/api/admin/school-registration/${courseRef}/${batchRef}/applications?state=PENDING_APPROVAL`,
        undefined,
        200,
      );
      const applicationsRows = applications.body.rows as Array<{
        ref: string;
        reference: string;
        revision: string;
      }>;
      const app = applicationsRows[0];
      expect(app).toBeTruthy();
      await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/school-registration/${courseRef}/${batchRef}/applications/${app.ref}`,
        {
          action: 'VERIFY_CONSENT',
          revision: app.revision,
          reference: `SYNTHETIC-CONSENT-${suffix}-${label}`,
          kind: 'GUARDIAN',
          verified: true,
        },
        200,
      );
      const refreshed = await http(
        adminPage,
        'admin',
        'GET',
        `/api/admin/school-registration/${courseRef}/${batchRef}/applications?state=PENDING_APPROVAL`,
        undefined,
        200,
      );
      const refreshedRows = refreshed.body.rows as Array<{
        reference: string;
        revision: string;
      }>;
      const currentApp = refreshedRows.find(
        (row) => row.reference === app.reference,
      );
      if (!currentApp) throw new Error('Application review row disappeared.');
      await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/school-registration/${courseRef}/${batchRef}/applications/${app.ref}`,
        {
          action: 'APPROVE',
          revision: currentApp.revision,
          sponsorshipRef: sponsorRef,
        },
        200,
      );
      const finalStatus = await http(
        page,
        label,
        'GET',
        statusPath,
        undefined,
        200,
      );
      expect(finalStatus.body.state).toBe('APPROVED');
      return { page, application: app.reference };
    }
    const registeredA = await registerStudent(
      studentA.id,
      'student-a',
      issuedA.token,
      batchARef,
      issuedA.sponsorRef,
    );
    const registeredB = await registerStudent(
      studentB.id,
      'student-b',
      issuedB.token,
      batchBRef,
      issuedB.sponsorRef,
    );

    const studentArow = await db.user.findUniqueOrThrow({
      where: { clerkUserId: studentA.id },
    });
    const studentBrow = await db.user.findUniqueOrThrow({
      where: { clerkUserId: studentB.id },
    });
    const studentARefResponse = await http(
      adminPage,
      'admin',
      'GET',
      `/api/admin/students?q=${encodeURIComponent(studentArow.studentId!)}`,
      undefined,
      200,
    );
    const studentBRefResponse = await http(
      adminPage,
      'admin',
      'GET',
      `/api/admin/students?q=${encodeURIComponent(studentBrow.studentId!)}`,
      undefined,
      200,
    );
    expect((studentARefResponse.body.rows as unknown[])[0]).toBeTruthy();
    const studentBRef = (
      studentBRefResponse.body.rows as Array<{ ref: string }>
    )[0].ref;

    const schedules = [
      {
        itemRef: insideLiveRef,
        localStart: new Date(Date.now() + 10 * 60000),
        label: 'inside',
      },
      {
        itemRef: outsideLiveRef,
        localStart: new Date(Date.now() + 45 * 60000),
        label: 'outside',
      },
    ];
    const localTime = (date: Date) => {
      const formatted = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(date);
      return formatted.replace(' ', 'T').slice(0, 16);
    };
    const liveSessionIds: Record<string, string> = {};
    const liveSessionRefs: Record<string, string> = {};
    for (const schedule of schedules) {
      const created = await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/session-builder/${courseRef}/${sectionRef}/schedule`,
        {
          requestId: randomUUID(),
          batchRef: batchARef,
          instructorRef,
          itemRef: schedule.itemRef,
          localStart: localTime(schedule.localStart),
          timezone: 'Asia/Kolkata',
          durationMinutes: 45,
          status: 'SCHEDULED',
        },
        200,
      );
      const sessionRef = created.body.ref as string;
      liveSessionRefs[schedule.label] = sessionRef;
      liveSessionIds[schedule.label] = localId('session', sessionRef);
      const detail = await http(
        adminPage,
        'admin',
        'GET',
        `/api/admin/session-builder/${courseRef}/${sectionRef}?batch=${batchARef}&occurrence=${sessionRef}`,
        undefined,
        200,
      );
      const scheduleRows = detail.body.schedules as Array<{
        ref: string;
        revision: string;
      }>;
      const row = scheduleRows.find(
        (candidate) => candidate.ref === sessionRef,
      );
      if (!row) throw new Error('Scheduled session row was not returned.');
      const syntheticUrl = `https://webinar.gg/mentoralm-test/${suffix.toLowerCase()}-${schedule.label}`;
      await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/session-builder/${courseRef}/${sectionRef}/${sessionRef}/access`,
        {
          action: 'SAVE',
          revision: row.revision,
          meetingUrl: syntheticUrl,
        },
        200,
      );
      const refreshed = await http(
        adminPage,
        'admin',
        'GET',
        `/api/admin/session-builder/${courseRef}/${sectionRef}?batch=${batchARef}&occurrence=${sessionRef}`,
        undefined,
        200,
      );
      const refreshedSchedules = refreshed.body.schedules as Array<{
        ref: string;
        revision: string;
      }>;
      const revised = refreshedSchedules.find(
        (candidate) => candidate.ref === sessionRef,
      );
      if (!revised) throw new Error('Scheduled session row disappeared.');
      await http(
        adminPage,
        'admin',
        'POST',
        `/api/admin/session-builder/${courseRef}/${sectionRef}/${sessionRef}/access`,
        {
          action: 'PUBLISH',
          revision: revised.revision,
        },
        200,
      );
    }

    await recordedPage(registeredA.page, 'student-a', '/learn', 200);
    const dashboard = await http(
      registeredA.page,
      'student-a',
      'GET',
      '/api/student/courses',
      undefined,
      200,
    );
    expect(JSON.stringify(dashboard.body)).toContain(courseId);
    await recordedPage(registeredA.page, 'student-a', '/learn/lectures', 200);
    const coursePage = `/learn/courses/${courseId}`;
    await recordedPage(registeredA.page, 'student-a', coursePage, 200);
    const courseView = await http(
      registeredA.page,
      'student-a',
      'GET',
      `/api/lms/courses/${courseId}`,
      undefined,
      200,
    );
    expect(JSON.stringify(courseView.body)).toContain('Private course PDF');
    const pdfPath = `/api/lms/courses/${courseId}/resources/${resourceId}/media?download=1`;
    const pdfResponse = await registeredA.page.request.get(pdfPath);
    trace.push({
      method: 'GET',
      path: pdfPath,
      status: pdfResponse.status(),
      actor: 'student-a',
    });
    console.log(
      `LIFECYCLE_HTTP GET ${safePath(pdfPath)} ${pdfResponse.status()} student-a`,
    );
    expect(pdfResponse.status(), `GET ${pdfPath}`).toBe(200);
    expect(pdfResponse.headers()['content-type']).toContain('application/pdf');
    expect((await pdfResponse.body()).subarray(0, 5).toString()).toBe('%PDF-');

    const assignmentPath = `/api/lms/academic/courses/${courseId}/assignments/${assignmentId}/submit`;
    const submission = await http(
      registeredA.page,
      'student-a',
      'POST',
      assignmentPath,
      {
        requestKey: randomUUID(),
        kind: 'TEXT',
        text: 'Synthetic route-level assignment submission.',
      },
      200,
    );
    expect(submission.body).toBeTruthy();

    const outsideJoinPath = `/api/lms/live-classes/${liveSessionIds.outside}`;
    await http(registeredA.page, 'student-a', 'POST', outsideJoinPath, {}, 403);
    const insideJoinPath = `/api/lms/live-classes/${liveSessionIds.inside}`;
    const joined = await http(
      registeredA.page,
      'student-a',
      'POST',
      insideJoinPath,
      {},
      200,
    );
    expect(joined.body.url).toMatch(/^https:\/\/webinar\.gg\//);

    const recordingPath = `/api/admin/sessions/${liveSessionRefs.inside}/recording`;
    const recordingUploadPath = `${recordingPath}/upload`;
    const mp4 = Buffer.alloc(24);
    mp4.writeUInt32BE(mp4.length, 0);
    mp4.write('ftyp', 4);
    mp4.write('isom', 8);
    mp4.writeUInt32BE(0, 12);
    mp4.write('isomiso2', 16);
    const deniedUpload = await registeredA.page.request.put(
      recordingUploadPath,
      {
        data: mp4,
        headers: {
          origin,
          'content-type': 'video/mp4',
          'x-recording-size': String(mp4.length),
          'x-recording-name': 'synthetic-recording.mp4',
          'x-recording-title': 'Unauthorized',
          'x-recording-description': '',
        },
        maxRedirects: 0,
      },
    );
    trace.push({
      method: 'PUT',
      path: recordingUploadPath,
      status: deniedUpload.status(),
      actor: 'student-a',
    });
    console.log(
      `LIFECYCLE_HTTP PUT ${safePath(recordingUploadPath)} ${deniedUpload.status()} student-a`,
    );
    expect(deniedUpload.status()).toBe(403);

    const crossOriginUpload = await adminPage.request.put(recordingUploadPath, {
      data: mp4,
      headers: {
        origin: 'https://untrusted.invalid',
        'content-type': 'video/mp4',
        'x-recording-size': String(mp4.length),
        'x-recording-name': 'synthetic-recording.mp4',
        'x-recording-title': 'Cross-site request',
        'x-recording-description': '',
      },
      maxRedirects: 0,
    });
    trace.push({
      method: 'PUT',
      path: recordingUploadPath,
      status: crossOriginUpload.status(),
      actor: 'admin-cross-origin',
    });
    console.log(
      `LIFECYCLE_HTTP PUT ${safePath(recordingUploadPath)} ${crossOriginUpload.status()} admin-cross-origin`,
    );
    expect(crossOriginUpload.status()).toBe(403);

    const uploadResponse = await adminPage.request.put(recordingUploadPath, {
      data: mp4,
      headers: {
        origin,
        'content-type': 'video/mp4',
        'x-recording-size': String(mp4.length),
        'x-recording-name': 'synthetic-recording.mp4',
        'x-recording-title': 'Synthetic%20Batch%20A%20recording',
        'x-recording-description':
          'Disposable%20local%20private%20recording%20fixture.',
      },
      maxRedirects: 0,
    });
    trace.push({
      method: 'PUT',
      path: recordingUploadPath,
      status: uploadResponse.status(),
      actor: 'admin',
    });
    console.log(
      `LIFECYCLE_HTTP PUT ${safePath(recordingUploadPath)} ${uploadResponse.status()} admin`,
    );
    expect(
      uploadResponse.status(),
      `PUT ${safePath(recordingUploadPath)}`,
    ).toBe(200);
    const recording = await db.batchSessionRecording.findUniqueOrThrow({
      where: { sessionId: liveSessionIds.inside },
    });
    await http(
      adminPage,
      'admin',
      'POST',
      recordingPath,
      {
        action: 'PUBLISH',
        revision: recording.revision,
      },
      200,
    );
    const playbackPath = `/api/lms/recordings/${liveSessionIds.inside}?course=${courseId}&item=${localId('item', insideLiveRef)}`;
    const playback = await registeredA.page.request.get(playbackPath, {
      headers: { range: 'bytes=0-15' },
    });
    trace.push({
      method: 'GET',
      path: playbackPath,
      status: playback.status(),
      actor: 'student-a',
    });
    console.log(
      `LIFECYCLE_HTTP GET ${safePath(playbackPath)} ${playback.status()} student-a`,
    );
    expect(playback.status(), `GET ${safePath(playbackPath)} Range`).toBe(206);
    expect(playback.headers()['cache-control']).toContain('no-store');

    const wrongBatchPlaybackPath = `/api/lms/recordings/${liveSessionIds.inside}?course=${courseId}&item=${localId('item', insideLiveRef)}`;
    const wrongBatch = await registeredB.page.request.get(
      wrongBatchPlaybackPath,
      { headers: { range: 'bytes=0-15' } },
    );
    trace.push({
      method: 'GET',
      path: wrongBatchPlaybackPath,
      status: wrongBatch.status(),
      actor: 'student-b',
    });
    console.log(
      `LIFECYCLE_HTTP GET ${safePath(wrongBatchPlaybackPath)} ${wrongBatch.status()} student-b`,
    );
    expect(
      wrongBatch.status(),
      `GET wrong Batch ${safePath(wrongBatchPlaybackPath)}`,
    ).toBeGreaterThanOrEqual(400);

    await http(
      adminPage,
      'admin',
      'POST',
      `/api/admin/students/${studentBRef}/access`,
      { value: 'DISABLED' },
      200,
    );
    const disabledCoursePath = `/api/lms/courses/${courseId}`;
    await http(
      registeredB.page,
      'student-b',
      'GET',
      disabledCoursePath,
      undefined,
      403,
    );
    const disabledPlayback = await registeredB.page.request.get(
      wrongBatchPlaybackPath,
      { headers: { range: 'bytes=0-15' } },
    );
    trace.push({
      method: 'GET',
      path: wrongBatchPlaybackPath,
      status: disabledPlayback.status(),
      actor: 'student-b-disabled',
    });
    console.log(
      `LIFECYCLE_HTTP GET ${safePath(wrongBatchPlaybackPath)} ${disabledPlayback.status()} student-b-disabled`,
    );
    expect(disabledPlayback.status()).toBeGreaterThanOrEqual(400);

    const marketplacePath =
      '/api/marketplace/commerce/ownership/synthetic-school-course';
    const marketplace = await http(
      registeredA.page,
      'student-a',
      'GET',
      marketplacePath,
      undefined,
      200,
    );
    expect(marketplace.body.owned).toBe(false);

    const appA = await db.schoolRegistrationApplication.findFirstOrThrow({
      where: { batchId: batchAId, userId: studentArow.id },
    });
    const appB = await db.schoolRegistrationApplication.findFirstOrThrow({
      where: { batchId: batchBId, userId: studentBrow.id },
    });
    const publishedCourse = await db.course.findUniqueOrThrow({
      where: { id: courseId },
      select: { published: true },
    });
    const finalState = {
      studentsWithIds: await db.user.count({
        where: {
          id: { in: [studentArow.id, studentBrow.id] },
          studentId: { not: null },
        },
      }),
      approvedApplications: await db.schoolRegistrationApplication.count({
        where: { state: 'APPROVED', id: { in: [appA.id, appB.id] } },
      }),
      consentVerifiedApplications: await db.schoolRegistrationApplication.count(
        {
          where: {
            id: { in: [appA.id, appB.id] },
            consentVerifiedAt: { not: null },
            consentBoundUserId: { not: null },
          },
        },
      ),
      enrollments: await db.enrollment.count({
        where: { userId: { in: [studentArow.id, studentBrow.id] }, courseId },
      }),
      activeMemberships: await db.batchMembership.count({
        where: {
          userId: { in: [studentArow.id, studentBrow.id] },
          batchId: { in: [batchAId, batchBId] },
          status: 'ACTIVE',
        },
      }),
      instructorsAssigned: await db.batchInstructor.count({
        where: { batchId: { in: [batchAId, batchBId] }, instructorId },
      }),
      coursePublished: publishedCourse.published,
      publishedLearningItems: await db.learningItem.count({
        where: { section: { courseId }, published: true },
      }),
      scheduledSessions: await db.batchSession.count({
        where: {
          batchId: batchAId,
          itemId: {
            in: [
              localId('item', insideLiveRef),
              localId('item', outsideLiveRef),
            ],
          },
        },
      }),
      assignmentSubmissions: await db.assignmentSubmission.count({
        where: { assignmentId, userId: studentArow.id },
      }),
      recordingStatus: (
        await db.batchSessionRecording.findUniqueOrThrow({
          where: { sessionId: liveSessionIds.inside },
        })
      ).status,
      marketplaceOfferings: await db.marketplaceOffering.count(),
      marketplaceEntitlements: await db.marketplaceEntitlement.count(),
      studentAOverride: studentArow.lmsAccessOverride,
      studentBOverride: (
        await db.user.findUniqueOrThrow({ where: { id: studentBrow.id } })
      ).lmsAccessOverride,
    };
    expect(finalState).toMatchObject({
      studentsWithIds: 2,
      approvedApplications: 2,
      consentVerifiedApplications: 2,
      enrollments: 2,
      activeMemberships: 2,
      instructorsAssigned: 2,
      coursePublished: true,
      publishedLearningItems: 4,
      scheduledSessions: 2,
      assignmentSubmissions: 1,
      recordingStatus: 'PUBLISHED',
      marketplaceOfferings: 0,
      marketplaceEntitlements: 0,
      studentAOverride: null,
      studentBOverride: 'DISABLED',
    });

    console.log(
      `SCHOOL_LIFECYCLE_HTTP ${JSON.stringify(trace.map((entry) => ({ ...entry, path: safePath(entry.path) })))}`,
    );
    console.log(`SCHOOL_LIFECYCLE_STATE ${JSON.stringify(finalState)}`);
    console.log(
      'SCHOOL_LIFECYCLE_PROVIDER_NOTE Synthetic Webinar.gg URL only; no provider verification was attempted.',
    );
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    await db.$disconnect();
    await Promise.all(
      clerkUsers.map((id) => clerk.users.deleteUser(id).catch(() => undefined)),
    );
  }
});
