import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { schoolFixture } from './helpers/school-batches';
import { schoolBrowser } from './helpers/school-batch-browser';
import { adminHandle } from '../src/lib/admin/handles';
const output = resolve('docs/reviews/programs-v2-sprint03');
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
  test(`Guided school Batch creation, assignments and scheduling at ${width}px`, async ({
    page,
  }) => {
    const f = await schoolFixture();
    try {
      await f.authoring.saveSection(f.course, null, {
        title: 'Session 01',
        description: null,
        published: false,
      });
      const errors = await schoolBrowser(page, f, bundle, css);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(
        `/admin/courses/${adminHandle('course', f.course)}?tab=batches`,
      );
      await page
        .getByRole('button', { name: 'Create School Batch', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByLabel('School name', { exact: true })
        .fill('Kishan Public School');
      await dialog
        .getByLabel('Batch name', { exact: true })
        .fill('Basic – Batch A');
      await dialog
        .getByLabel('Unique batch code', { exact: true })
        .fill('KPS-BASIC-A');
      await dialog
        .getByLabel('Batch starts (local date and time)', { exact: true })
        .fill('2030-01-01T08:00');
      await dialog
        .getByLabel('Batch ends (local date and time)', { exact: true })
        .fill('2030-12-31T18:00');
      await dialog.getByLabel('School Teacher', { exact: true }).check();
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: 'Basic – Batch A', exact: true }),
      ).toBeVisible();
      const batch = await f.db.batch.findFirstOrThrow();
      expect(batch.courseId).toBe(f.course);
      expect(batch.schoolName).toBe('Kishan Public School');
      expect(batch.lmsAccessEnabled).toBe(false);
      expect(await f.db.batchInstructor.count()).toBe(1);
      await page
        .getByRole('button', { name: 'Edit Batch', exact: true })
        .click();
      await dialog
        .getByLabel('Batch name', { exact: true })
        .fill('Basic – School Batch A');
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await page
        .getByRole('button', { name: 'Assign Instructor', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Remove School Teacher', exact: true })
        .click();
      await expect.poll(() => f.db.batchInstructor.count()).toBe(0);
      await page
        .getByLabel('Eligible instructor', { exact: true })
        .selectOption({ label: 'School Teacher' });
      await page
        .getByRole('button', { name: 'Assign Instructor', exact: true })
        .click();
      await expect.poll(() => f.db.batchInstructor.count()).toBe(1);
      await page
        .getByRole('button', { name: 'Student Registration', exact: true })
        .click();
      await expect(
        page.getByText(/Manual review only\. Invitation possession/),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Student Registration', exact: true })
        .focus();
      await page.screenshot({
        path: `${output}/${width}-batch-workspace.png`,
        fullPage: true,
      });
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page
        .getByRole('button', { name: 'Scheduled Sessions', exact: true })
        .click();
      await page
        .getByLabel('Curriculum session to schedule', { exact: true })
        .selectOption({ label: 'Session 01' });
      await page
        .getByRole('button', { name: 'Schedule Session', exact: true })
        .click();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel('Batch', { exact: true })).toHaveValue(
        adminHandle('batch', batch.id),
      );
      await expect(
        dialog.getByLabel('Timezone (IANA name)', { exact: true }),
      ).toHaveValue('Asia/Kolkata');
      await dialog
        .getByLabel('Instructor', { exact: true })
        .selectOption({ label: 'Instructor Example' });
      await dialog.getByLabel('Start date', { exact: true }).fill('2030-02-01');
      await dialog.getByLabel('Start time', { exact: true }).fill('16:00');
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        dialog.getByLabel('Webinar.gg meeting URL', { exact: true }),
      ).toBeVisible();
      expect(await f.db.batchSession.count()).toBe(1);
      expect(await f.db.enrollment.count()).toBe(0);
      expect(await f.db.marketplaceEntitlement.count()).toBe(0);
      await page.screenshot({
        path: `${output}/${width}-batch-scheduling.png`,
        fullPage: false,
      });
      await dialog
        .getByRole('button', { name: 'Close dialog', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByRole('button', {
          name: 'Open session workspace',
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Open session workspace', exact: true })
        .click();
      await expect(
        dialog.getByLabel('Schedule to edit', { exact: true }),
      ).not.toHaveValue('');
      await expect(dialog.getByLabel('Batch', { exact: true })).toHaveValue(
        adminHandle('batch', batch.id),
      );
      if (width === 1440) {
        await dialog
          .getByLabel('Schedule to edit', { exact: true })
          .selectOption('');
        await dialog
          .getByLabel('Start date', { exact: true })
          .fill('2030-02-02');
        await dialog.getByLabel('Start time', { exact: true }).fill('16:00');
        await dialog
          .getByRole('button', { name: 'Save changes', exact: true })
          .click();
        await expect(
          dialog.getByLabel('Webinar.gg meeting URL', { exact: true }),
        ).toBeVisible();
        await expect.poll(() => f.db.batchSession.count()).toBe(2);
      }
      expect(errors).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await f.cleanup();
    }
  });
test('Academic-only staff get intentional Batch permission state', async ({
  page,
}) => {
  const f = await schoolFixture();
  try {
    const errors = await schoolBrowser(page, f, bundle, css, {
      academicOnly: true,
    });
    await page.goto(
      `/admin/courses/${adminHandle('course', f.course)}?tab=batches`,
    );
    await expect(
      page.getByText(/Batch management requires Batches permission/),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Create School Batch', exact: true }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await f.cleanup();
  }
});
