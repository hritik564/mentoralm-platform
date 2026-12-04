import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  registrationFixture,
  acknowledgement,
} from './helpers/school-registration';
import { schoolBrowser } from './helpers/school-batch-browser';
import { adminHandle } from '../src/lib/admin/handles';
import { GET as entryHtml } from '../src/app/school-invite/route';
import { GET as entryScript } from '../src/app/school-invite/bootstrap/route';
const output = resolve('docs/reviews/programs-v2-sprint04');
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
        'foundation',
        'navigation',
        'auth',
        'dashboard',
        'dashboard-theme',
        'admin',
        'admin-academic',
        'admin-workspaces',
        'admin-learning',
        'admin-programs',
        'lms',
        'school-registration',
      ].map((n) => readFile(`src/styles/${n}.css`, 'utf8')),
    )
  ).join('\n');
});
for (const width of [1440, 820, 390])
  test(`Manual school registration administration and student outcomes at ${width}px`, async ({
    page,
  }) => {
    const f = await registrationFixture();
    try {
      const issued = await f.invite(),
        browser = await f.registration.exchange(issued.token);
      await f.submit(browser, f.student.id, acknowledgement);
      const errors = await schoolBrowser(page, f, bundle, css);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(
        `/admin/courses/${adminHandle('course', f.course)}?tab=batches&batch=${adminHandle('batch', f.batch)}`,
      );
      await page
        .getByRole('button', { name: 'Student Registration', exact: true })
        .click();
      await expect(
        page.getByRole('heading', {
          name: 'Student Registration',
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Create Invitation', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByLabel('Invitation expiry (your local time)', { exact: true })
        .fill('2030-01-15T10:00');
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByLabel('New registration link', { exact: true }),
      ).toHaveValue(/\/school-invite#invite=[A-Za-z0-9_-]{43}$/);
      if (width === 1440) {
        await page
          .context()
          .grantPermissions(['clipboard-read', 'clipboard-write']);
        await page
          .getByRole('button', { name: 'Copy Registration Link', exact: true })
          .click();
        await expect(
          page
            .getByRole('status')
            .filter({ hasText: 'Registration link copied.' }),
        ).toBeVisible();
      }
      await page
        .getByRole('button', { name: 'Hide link', exact: true })
        .click();
      await expect(
        page.getByLabel('New registration link', { exact: true }),
      ).toHaveCount(0);
      await page
        .getByRole('button', {
          name: 'Record sponsorship attestation',
          exact: true,
        })
        .click();
      await dialog
        .getByLabel('External authorization reference', { exact: true })
        .fill('SCHOOL_TEST_APPROVAL');
      await dialog
        .getByLabel('Approved seat limit', { exact: true })
        .fill('10');
      await dialog
        .getByLabel('Authorization expiry (your local time)', { exact: true })
        .fill('2030-01-15T10:00');
      await dialog.getByRole('checkbox').check();
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      const application = await f.application(browser);
      const row = page
        .getByRole('listitem')
        .filter({ hasText: application.publicRef });
      await expect(
        row.getByRole('button', { name: 'Approve Enrollment', exact: true }),
      ).toBeDisabled();
      await row
        .getByRole('button', {
          name: 'Record consent attestation',
          exact: true,
        })
        .click();
      await dialog
        .getByLabel('Consent verification reference', { exact: true })
        .fill('CONSENT_TEST_VERIFIED');
      await dialog.getByRole('checkbox').check();
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        row.getByRole('button', { name: 'Approve Enrollment', exact: true }),
      ).toBeEnabled();
      await row
        .getByRole('button', { name: 'Approve Enrollment', exact: true })
        .click();
      await dialog
        .getByLabel('Staff-attested sponsorship', { exact: true })
        .selectOption({ index: 1 });
      await dialog.getByRole('checkbox').check();
      await dialog
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => f.db.enrollment.count()).toBe(1);
      await page
        .getByLabel('Application state', { exact: true })
        .selectOption('APPROVED');
      await expect(
        page.getByText('Enrollment: ENROLLED', { exact: true }),
      ).toBeVisible();
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page
        .getByRole('button', { name: 'Create Invitation', exact: true })
        .focus();
      await page.screenshot({
        path: `${output}/${width}-registration-admin.png`,
        fullPage: false,
      });
      await page.unroute('**/*');
      await schoolBrowser(page, f, bundle, css, {
        registration: { browser, userId: f.student.id },
      });
      await page.goto('/school-registration');
      await expect(page.getByRole('status')).toContainText('APPROVED');
      await expect(page.getByRole('status')).toContainText('ENROLLED');
      await expect(page.getByText(/LMS access still depends/)).toBeVisible();
      const markup = await page.content();
      expect(markup).not.toContain(issued.token);
      expect(markup).not.toContain(browser);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: `${output}/${width}-registration-student.png`,
        fullPage: false,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(await f.db.marketplaceEntitlement.count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await f.cleanup();
    }
  });
test('Existing student submits a pending application; anonymous signup waits for staff consent review', async ({
  page,
}) => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await schoolBrowser(page, f, bundle, css, { registration: { browser } });
    await page.goto('/school-registration');
    await expect(
      page.getByRole('link', {
        name: 'Create account after staff review',
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Sign in', exact: true }),
    ).toHaveAttribute('href', '/school-registration/sign-in');
    await f.verify(browser);
    await page.reload();
    await expect(
      page.getByRole('link', {
        name: 'Create account after staff review',
        exact: true,
      }),
    ).toHaveAttribute('href', '/school-registration/sign-up');
    await page.unroute('**/*');
    await schoolBrowser(page, f, bundle, css, {
      registration: { browser, userId: f.student.id },
    });
    await page.goto('/school-registration');
    expect((await f.application(browser)).claimedAt).toBeNull();
    await expect(
      page.getByRole('button', { name: 'Continue with this account' }),
    ).toBeVisible();
    await page
      .getByRole('button', {
        name: 'Continue with this account',
        exact: true,
      })
      .click();
    await expect(
      page.getByRole('button', { name: 'Submit for review', exact: true }),
    ).toBeVisible();
    await page.getByRole('checkbox').check();
    await page
      .getByRole('button', { name: 'Submit for review', exact: true })
      .click();
    await expect(page.getByRole('status')).toHaveText('PENDING APPROVAL');
    expect(await f.db.enrollment.count()).toBe(0);
    expect(await f.db.batchMembership.count()).toBe(0);
  } finally {
    await f.cleanup();
  }
});
test('Cross-site navigation and status reads cannot claim identity; explicit account action is required', async ({
  page,
}) => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await schoolBrowser(page, f, bundle, css, {
      registration: { browser, userId: f.student.id },
    });
    await page.route('http://attacker.test/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<a href="http://127.0.0.1:3191/school-registration">Continue</a>',
      }),
    );
    await page.goto('http://attacker.test/');
    await page.getByRole('link', { name: 'Continue' }).click();
    await expect(
      page.getByRole('button', { name: 'Continue with this account' }),
    ).toBeVisible();
    const before = await f.application(browser),
      auditsBefore = await f.db.academicAudit.count();
    expect(before.userId).toBeNull();
    expect(before.claimedAt).toBeNull();
    await page.reload();
    expect((await f.application(browser)).claimedAt).toBeNull();
    expect(await f.db.academicAudit.count()).toBe(auditsBefore);
  } finally {
    await f.cleanup();
  }
});
test('Fragment exchange removes the bearer before navigation and sends no token in any request URL', async ({
  page,
}) => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      urls: string[] = [];
    let browser = '';
    const html = await (await entryHtml()).text(),
      script = await entryScript().text();
    await page.route('**/*', async (route) => {
      const r = route.request(),
        u = new URL(r.url());
      urls.push(r.url());
      if (u.origin !== 'http://127.0.0.1:3191') {
        await route.abort();
        throw Error('External request blocked');
      }
      if (u.pathname === '/school-invite')
        await route.fulfill({ contentType: 'text/html', body: html });
      else if (u.pathname === '/school-invite/bootstrap')
        await route.fulfill({ contentType: 'text/javascript', body: script });
      else if (u.pathname === '/api/school-registration/exchange') {
        browser = await f.registration.exchange(r.postDataJSON().token);
        await route.fulfill({
          contentType: 'application/json',
          body: '{"ready":true}',
        });
      } else
        await route.fulfill({
          contentType: 'text/html',
          body: '<html lang="en"><title>Registration</title><main>Token-free destination</main></html>',
        });
    });
    await page.goto(`http://127.0.0.1:3191/school-invite#invite=${i.token}`);
    await expect(page).toHaveURL('http://127.0.0.1:3191/school-registration');
    expect(urls.every((u) => !u.includes(i.token))).toBe(true);
    expect(await page.content()).not.toContain(i.token);
    expect(browser).not.toBe('');
  } finally {
    await f.cleanup();
  }
});
