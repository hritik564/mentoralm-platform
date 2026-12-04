import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { guidedFixture } from './helpers/guided-session-fixture';
import { guidedBrowser } from './helpers/guided-session-browser';
const output = resolve('docs/reviews/programs-v2-sprint02');
let bundle: string, css: string;
test.beforeAll(async () => {
  await mkdir(output, { recursive: true });
  execFileSync(process.execPath, ['tests/helpers/admin-ui/build.cjs'], {
    env: { ...process.env, MENTORALM_ADMIN_UI_OUTPUT: output },
    stdio: 'pipe',
  });
  bundle = await readFile(output + '/fixture-bundle.js', 'utf8');
  css = (
    await Promise.all(
      [
        'tokens',
        'global',
        'dashboard',
        'dashboard-theme',
        'admin',
        'admin-academic',
        'admin-workspaces',
        'admin-learning',
        'admin-programs',
        'lms',
      ].map((n) => readFile(`src/styles/${n}.css`, 'utf8')),
    )
  ).join('\n');
});
for (const width of [1440, 820, 390])
  test(`Guided session workspace, scheduling, private access and preview at ${width}px`, async ({
    page,
  }) => {
    const f = await guidedFixture();
    try {
      const errors = await guidedBrowser(page, f, bundle, css);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`/admin/courses/${f.ref}?tab=curriculum`);
      await page
        .getByRole('button', { name: 'Open session', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog
        .getByLabel('Description', { exact: true })
        .fill('A guided introduction to AI');
      await dialog
        .getByLabel('Learning objectives (one per line, up to 12)', {
          exact: true,
        })
        .fill('Explain AI\nIdentify examples');
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect
        .poll(
          async () =>
            (await f.db.section.findUniqueOrThrow({ where: { id: f.section } }))
              .objectives,
        )
        .toEqual(['Explain AI', 'Identify examples']);
      await dialog
        .getByRole('button', { name: 'Batch Scheduling', exact: true })
        .click();
      await dialog
        .getByLabel('Batch', { exact: true })
        .selectOption({ label: 'SCHOOL-A' });
      await dialog
        .getByLabel('Instructor', { exact: true })
        .selectOption({ label: 'Instructor Example' });
      await dialog.getByLabel('Start date', { exact: true }).fill('2030-01-01');
      await dialog.getByLabel('Start time', { exact: true }).fill('16:00');
      await dialog
        .getByLabel('Timezone (IANA name)', { exact: true })
        .fill('Asia/Kolkata');
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        dialog.getByLabel('Webinar.gg meeting URL', { exact: true }),
      ).toBeVisible();
      await dialog
        .getByLabel('Webinar.gg meeting URL', { exact: true })
        .fill('https://webinar.gg/join/school-a');
      await dialog
        .getByRole('button', {
          name: 'Save private Webinar.gg access',
          exact: true,
        })
        .click();
      await expect
        .poll(
          async () =>
            (await f.db.batchSessionLiveAccess.findFirstOrThrow()).meetingUrl,
        )
        .toBe('https://webinar.gg/join/school-a');
      if (width === 1440) {
        await dialog
          .getByRole('button', { name: 'Batch Scheduling', exact: true })
          .click();
        await dialog
          .getByLabel('Schedule to edit', { exact: true })
          .selectOption('');
        await dialog
          .getByLabel('Batch', { exact: true })
          .selectOption({ label: 'SCHOOL-B' });
        await dialog
          .getByLabel('Start date', { exact: true })
          .fill('2030-01-02');
        await dialog.getByLabel('Start time', { exact: true }).fill('16:00');
        await dialog
          .getByLabel('Timezone (IANA name)', { exact: true })
          .fill('Asia/Kolkata');
        await dialog
          .getByRole('button', { name: 'Save changes', exact: true })
          .click();
        await expect.poll(() => f.db.batchSession.count()).toBe(2);
        expect(await f.db.learningItem.count()).toBe(1);
      }
      await dialog
        .getByRole('button', { name: 'Review student visibility', exact: true })
        .click();
      await expect(
        dialog.getByText('Publish the Course.', { exact: true }).first(),
      ).toBeVisible();
      await expect(
        dialog.getByRole('button', {
          name: /Publish Live Access for SCHOOL-A/,
        }),
      ).toBeDisabled();
      await page.screenshot({
        path: `${output}/${width}-visibility-draft.png`,
        fullPage: false,
      });
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      // Publish through canonical services, then inspect the same real workspace.
      const occurrence = await f.db.batchSession.findFirstOrThrow({
        where: { batch: { name: 'SCHOOL-A' } },
      });
      await f.authoring.saveItem(f.course, f.section, occurrence.itemId!, {
        title: 'AI introduction',
        type: 'LIVE_SESSION',
        required: true,
        published: true,
      });
      await f.authoring.saveSection(f.course, f.section, {
        title: 'Session 01 — AI introduction',
        description: 'A guided introduction to AI',
        published: true,
      });
      const course = await f.db.course.findUniqueOrThrow({
        where: { id: f.course },
      });
      await f.authoring.saveCourse(f.course, {
        title: course.title,
        description: course.description,
        programId: course.programId,
        thumbnailPath: course.thumbnailPath,
        thumbnailAlt: course.thumbnailAlt,
        publicPath: course.publicPath,
        published: true,
        academicCompletionEnabled: false,
        certificateEnabled: false,
        requiredAttendancePercent: null,
      });
      await page.reload();
      await expect(
        dialog.getByRole('button', {
          name: /Publish Live Access for SCHOOL-A/,
        }),
      ).toBeEnabled();
      await dialog
        .getByRole('button', { name: /Publish Live Access for SCHOOL-A/ })
        .click();
      await expect(
        dialog.getByRole('button', {
          name: /Unpublish Live Access for SCHOOL-A/,
        }),
      ).toBeVisible();
      await page.screenshot({
        path: `${output}/${width}-visibility-published.png`,
        fullPage: false,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (width === 1440) {
        await dialog
          .getByRole('button', { name: 'Batch Scheduling', exact: true })
          .click();
        const schedule = await f.db.batchSession.findFirstOrThrow({
          where: { batch: { name: 'SCHOOL-A' } },
        });
        await dialog
          .getByLabel('Schedule to edit', { exact: true })
          .selectOption({ index: 1 });
        await dialog
          .getByRole('button', { name: 'Mark class held', exact: true })
          .click();
        await expect
          .poll(
            async () =>
              (
                await f.db.batchSession.findUniqueOrThrow({
                  where: { id: schedule.id },
                })
              ).status,
          )
          .toBe('HELD');
        await dialog
          .getByRole('button', { name: 'Cancel class', exact: true })
          .click();
        await expect
          .poll(
            async () =>
              (
                await f.db.batchSession.findUniqueOrThrow({
                  where: { id: schedule.id },
                })
              ).status,
          )
          .toBe('CANCELLED');
      }
      expect(errors).toEqual([]);
      expect(await f.db.batchSession.count()).toBe(width === 1440 ? 2 : 1);
      expect(await f.db.attendanceRecord.count()).toBe(0);
      expect(await f.db.marketplaceEntitlement.count()).toBe(0);
    } finally {
      await f.cleanup();
    }
  });
test('Academic-only administrator sees scheduling denial without private meeting links', async ({
  page,
}) => {
  const f = await guidedFixture();
  try {
    const errors = await guidedBrowser(page, f, bundle, css, {
      academicOnly: true,
    });
    await page.goto(`/admin/courses/${f.ref}?tab=curriculum`);
    await page
      .getByRole('button', { name: 'Schedule Live Class', exact: true })
      .click();
    await expect(
      page
        .getByRole('dialog')
        .getByText('Your permissions do not include Batch scheduling.', {
          exact: true,
        }),
    ).toBeVisible();
    await expect(page.getByLabel('Batch', { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await f.cleanup();
  }
});
test('Authorized student join is server-obtained; initial markup never contains the private URL', async ({
  page,
}) => {
  const f = await guidedFixture();
  try {
    const id = await f.guided.schedule(f.course, f.section, null, {
      requestId: randomUUID(),
      batchId: f.batches[0].id,
      instructorId: f.instructor.id,
      itemId: null,
      localStart: '2030-01-01T16:00',
      timezone: 'Asia/Kolkata',
      durationMinutes: 60,
      status: 'SCHEDULED',
    });
    const occurrence = await f.db.batchSession.findUniqueOrThrow({
      where: { id },
    });
    await f.authoring.saveItem(f.course, f.section, occurrence.itemId!, {
      title: 'AI introduction',
      type: 'LIVE_SESSION',
      required: true,
      published: true,
    });
    await f.authoring.saveSection(f.course, f.section, {
      title: 'Session 01 — AI introduction',
      description: 'A guided introduction to AI',
      published: true,
    });
    await f.db.course.update({
      where: { id: f.course },
      data: { published: true },
    });
    let row = await f.db.batchSessionLiveAccess.findUniqueOrThrow({
      where: { sessionId: id },
    });
    await f.guided.access(f.course, f.section, id, {
      action: 'SAVE',
      revision: row.revision,
      meetingUrl: 'https://webinar.gg/join/student-private',
    });
    row = await f.db.batchSessionLiveAccess.findUniqueOrThrow({
      where: { sessionId: id },
    });
    await f.guided.access(f.course, f.section, id, {
      action: 'PUBLISH',
      revision: row.revision,
    });
    const errors = await guidedBrowser(page, f, bundle, css, { student: true });
    await page.goto('/learn/lectures');
    await expect(
      page.getByRole('heading', {
        name: 'Session 01 — AI introduction',
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText(/Instructor Example/)).toBeVisible();
    expect(await page.content()).not.toContain(
      'https://webinar.gg/join/student-private',
    );
    await page
      .getByRole('button', { name: 'Join Live Class', exact: true })
      .click();
    await expect(page).toHaveURL('https://webinar.gg/join/student-private');
    expect(await page.title()).toBe('Test handoff');
    expect(errors).toEqual([]);
    expect(await f.db.attendanceRecord.count()).toBe(0);
  } finally {
    await f.cleanup();
  }
});
