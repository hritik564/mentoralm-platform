import { test, expect } from '@playwright/test';
import { loadEnvConfig } from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { verifiedLmsTestDatabase } from './helpers/mobile-acceptance-database';
import { signInTestAccount, signOutTestAccount } from './helpers/clerk-session';
loadEnvConfig(process.cwd(), true);

async function waitForClerkWidget(page: import('@playwright/test').Page) {
  // Assert the user-facing Clerk control instead of relying on its internal global.
  await expect(page.getByLabel('Email address')).toBeVisible({
    timeout: 30_000,
  });
}

test('signed-out entry, safe deep return and responsive themes', async ({
  page,
  context,
}) => {
  const { clerkSetup, setupClerkTestingToken } =
    await import('@clerk/testing/playwright');
  await clerkSetup();
  await setupClerkTestingToken({ page });
  const productionRoot = await context.request.get('/', {
    headers: { host: 'students.mentoralm.com' },
    maxRedirects: 0,
  });
  expect(productionRoot.status()).toBe(307);
  expect(productionRoot.headers().location).toBe(
    'https://students.mentoralm.com/sign-in?redirect_url=%2Flearn',
  );
  const deep =
    '/learn/courses/local_owner_1dd841f253c80d4e_course/lessons/lesson_example';
  await context.addCookies([
    {
      name: '__session',
      value: 'invalid-expired-session',
      url: 'http://localhost:3137',
    },
  ]);
  await page.goto(deep);
  await expect(page).toHaveURL(
    `/lms-auth/sign-in?redirect_url=${encodeURIComponent(deep)}`,
  );
  await expect(
    page.getByRole('heading', { name: 'Welcome back.' }),
  ).toBeVisible();
  await waitForClerkWidget(page);
  await expect(page.getByLabel('Email address')).toBeVisible();
  await mkdir('docs/reviews/lms-auth-final', { recursive: true });
  for (const theme of ['light', 'dark'] as const) {
    await context.addCookies([
      {
        name: 'mentoralm-product-theme',
        value: theme,
        url: 'http://localhost:3137',
      },
    ]);
    for (const mode of ['sign-in', 'sign-up'] as const) {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(`/lms-auth/${mode}`);
      await page.addStyleTag({
        content: 'nextjs-portal { display: none !important; }',
      });
      await waitForClerkWidget(page);
      for (const width of [320, 360, 375, 390, 414, 430, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator('.lms-shell')).toHaveAttribute(
          'data-lms-theme',
          theme,
        );
        await expect(
          page.getByRole('link', { name: 'MentoraLM home' }),
        ).toBeVisible();
        await expect(
          page.getByRole('heading', { name: /Ready to shape your future\?/ }),
        ).toBeVisible();
        await expect(page.locator('.lms-auth-emphasis svg')).toHaveCount(1);
        await expect(page.getByLabel('Email address')).toBeVisible();
        await expect(
          page.getByRole('button', { name: /Google/ }),
        ).toBeVisible();
        expect(
          await page.evaluate((expectedTheme) => {
            const images = Array.from(
              document.querySelectorAll<HTMLImageElement>(
                '.lms-auth-wordmark img',
              ),
            );
            const image = images.find((candidate) => candidate.offsetWidth > 0);
            const panel =
              document.querySelector<HTMLElement>('.lms-auth-panel');
            const rect = panel?.getBoundingClientRect();
            const brand =
              document.querySelector<HTMLElement>('.lms-auth-wordmark');
            return {
              noHorizontalOverflow:
                document.documentElement.scrollWidth <= innerWidth,
              logoUsesApprovedAsset:
                images.length === 2 &&
                !!image &&
                image.src.endsWith(
                  expectedTheme === 'light'
                    ? '/brand/mentoralm-logo-horizontal-full-transparent-light.png'
                    : '/brand/mentoralm-logo-horizontal-full-transparent.png',
                ) &&
                (expectedTheme === 'light'
                  ? image.naturalWidth === 2173 && image.naturalHeight === 724
                  : image.naturalWidth === 2178 && image.naturalHeight === 722),
              logoBackground: brand && getComputedStyle(brand).backgroundColor,
              panelInsideViewport:
                !!rect && rect.left >= 0 && rect.right <= innerWidth,
            };
          }, theme),
        ).toMatchObject({
          noHorizontalOverflow: true,
          logoUsesApprovedAsset: true,
          logoBackground: 'rgba(0, 0, 0, 0)',
          panelInsideViewport: true,
        });
        if ([320, 390, 1440].includes(width)) {
          const axe = await new AxeBuilder({ page }).analyze();
          expect(axe.violations).toEqual([]);
        }
        if ([375, 390].includes(width) || width === 1440) {
          const breakpoint = width < 600 ? `mobile-${width}` : 'desktop';
          await page.screenshot({
            path: `docs/reviews/lms-auth-final/${breakpoint}-${mode}-${theme}.png`,
            fullPage: true,
          });
        }
        await page.getByLabel('Email address').focus();
        await expect(page.getByLabel('Email address')).toBeFocused();
        await page.keyboard.press('Tab');
        expect(
          await page.evaluate(() => document.activeElement?.tagName),
        ).not.toBe('BODY');
      }
    }
  }
  await page.getByRole('button', { name: 'Dark mode', exact: true }).click();
  await expect(page.locator('.lms-shell')).toHaveAttribute(
    'data-lms-theme',
    'light',
  );
  await page.reload();
  await expect(page.locator('.lms-shell')).toHaveAttribute(
    'data-lms-theme',
    'light',
  );
  await page.goto('/lms-auth/sign-in?redirect_url=https%3A%2F%2Fevil.example');
  await expect(
    page.getByText('We’ll continue at your learning home after sign-in.'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/lms-auth\/sign-up\?redirect_url=%2Flearn/);
  await waitForClerkWidget(page);
  await expect(page.getByLabel('Email address')).toBeVisible();
  await page.goto('/learn');
  await expect(page).toHaveURL('/lms-auth/sign-in?redirect_url=%2Flearn');
});
test('existing shared account skips entry and preserves course authorization, support, profile and logout', async ({
  page,
  context,
}) => {
  const owner = process.env.LMS_UI_OWNER;
  if (!owner) throw Error('Explicit seeded Development owner required.');
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const { clerkSetup, setupClerkTestingToken } =
    await import('@clerk/testing/playwright');
  const browserDiagnostics: {
    consoleErrors: string[];
    pageErrors: string[];
    failedRequests: string[];
    clerkResponses: Array<{ host: string; resource: string; status: number }>;
  } = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    clerkResponses: [],
  };
  const safeMessage = (message: string) =>
    message
      .replace(/https?:\/\/[^\s)]+/g, '[url]')
      .replace(
        /\b(?:ticket|token|secret|authorization|cookie)\b[^\s]*/gi,
        '[redacted]',
      )
      .slice(0, 160);
  page.on('console', (message) => {
    if (message.type() === 'error')
      browserDiagnostics.consoleErrors.push(safeMessage(message.text()));
  });
  page.on('pageerror', (error) =>
    browserDiagnostics.pageErrors.push(safeMessage(error.message)),
  );
  page.on('requestfailed', (request) => {
    try {
      const url = new URL(request.url());
      if (/clerk/i.test(url.hostname))
        browserDiagnostics.failedRequests.push(
          `${url.hostname}${url.pathname.split('/').slice(0, 3).join('/')}: ${safeMessage(request.failure()?.errorText ?? 'failed')}`,
        );
    } catch {
      browserDiagnostics.failedRequests.push('unparseable request URL');
    }
  });
  page.on('response', (response) => {
    try {
      const url = new URL(response.url());
      const isClerk = /clerk/i.test(url.hostname);
      const isScript = response.request().resourceType() === 'script';
      if (
        isClerk &&
        (isScript || response.status() >= 400) &&
        browserDiagnostics.clerkResponses.length < 12
      )
        browserDiagnostics.clerkResponses.push({
          host: url.hostname,
          resource: isScript ? 'script' : 'non-script-error',
          status: response.status(),
        });
    } catch {
      // Ignore non-URL response metadata; never log full URLs or response bodies.
    }
  });
  const users = owner.startsWith('user_')
    ? [await clerk.users.getUser(owner)]
    : (await clerk.users.getUserList({ emailAddress: [owner], limit: 2 })).data;
  if (users.length !== 1) throw Error('Exactly one existing owner required.');
  const { db } = await verifiedLmsTestDatabase();
  let signedIn = false;
  try {
    const actor = await db.user.findUniqueOrThrow({
      where: { clerkUserId: users[0].id },
    });
    const course = await db.enrollment.findFirstOrThrow({
      where: { userId: actor.id },
      select: { courseId: true },
    });
    await clerkSetup();
    await setupClerkTestingToken({ page });
    await page.goto('/lms-auth/sign-in?redirect_url=%2Flearn');
    try {
      await signInTestAccount(page, users[0].id);
    } catch (error) {
      const clerkState = await page.evaluate(() => {
        const client = (
          window as unknown as {
            Clerk?: {
              loaded?: boolean;
              client?: { signIn?: { create?: unknown } };
            };
          }
        ).Clerk;
        return {
          globalPresent: !!client,
          loaded: client?.loaded ?? false,
          clientPresent: !!client?.client,
          signInCreate: typeof client?.client?.signIn?.create,
          clerkScripts: Array.from(document.scripts)
            .filter((script) => {
              try {
                return /clerk/i.test(new URL(script.src).hostname);
              } catch {
                return false;
              }
            })
            .slice(0, 4)
            .map((script) => {
              const url = new URL(script.src);
              return {
                host: url.hostname,
                pathname: url.pathname.split('/').slice(0, 4).join('/'),
              };
            }),
          performanceScriptStatuses: performance
            .getEntriesByType('resource')
            .filter((entry) => /clerk-js/i.test(entry.name))
            .slice(-4)
            .map((entry) => {
              const url = new URL(entry.name);
              const responseStatus =
                'responseStatus' in entry ? Number(entry.responseStatus) : null;
              return { host: url.hostname, responseStatus };
            }),
        };
      });
      console.error(
        `[sanitized Clerk browser diagnostics] ${JSON.stringify({
          clerkState,
          ...browserDiagnostics,
        })}`,
      );
      throw error;
    }
    signedIn = true;
    const clerkState = await page.evaluate(() => {
      const client = (
        window as unknown as {
          Clerk?: {
            loaded?: boolean;
            client?: { signIn?: { create?: unknown } };
          };
        }
      ).Clerk;
      return {
        globalPresent: !!client,
        loaded: client?.loaded ?? false,
        clientPresent: !!client?.client,
        signInCreate: typeof client?.client?.signIn?.create,
      };
    });
    console.info(
      `[sanitized Clerk browser diagnostics] ${JSON.stringify({
        clerkState,
        consoleErrors: browserDiagnostics.consoleErrors,
        pageErrors: browserDiagnostics.pageErrors,
        failedRequests: browserDiagnostics.failedRequests,
        clerkResponses: browserDiagnostics.clerkResponses,
      })}`,
    );
    await page.goto('/lms-auth/sign-in');
    await expect(page).toHaveURL('/learn');
    await expect(page.locator('.lms-shell')).toBeVisible();
    await page.goto(
      `/lms-auth/sign-in?redirect_url=${encodeURIComponent(`/learn/courses/${course.courseId}`)}`,
    );
    await expect(page).toHaveURL(`/learn/courses/${course.courseId}`);
    await expect(page.locator('.lms-shell')).toBeVisible();
    const lessonLink = page.locator('a[href*="/lessons/"]').first();
    if (await lessonLink.count()) {
      const lessonPath = await lessonLink.getAttribute('href');
      if (!lessonPath) throw Error('Published lesson link has no route.');
      await page.goto(
        `/lms-auth/sign-in?redirect_url=${encodeURIComponent(lessonPath)}`,
      );
      await expect(page).toHaveURL(lessonPath);
      await expect(page.locator('.lms-content h1').first()).toBeVisible();
    }
    await page.goto('/learn/courses/foreign-course');
    await expect(
      page.getByRole('heading', { name: 'Course not available' }),
    ).toBeVisible();
    for (const path of ['/learn/support', '/learn/profile']) {
      await page.goto(path);
      await expect(page).toHaveURL(path);
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
      ).toBeVisible();
    }
    await mkdir('docs/reviews/student-schedule', { recursive: true });
    await mkdir('docs/reviews/lms-auth-final', { recursive: true });
    for (const theme of ['light', 'dark'] as const) {
      await context.addCookies([
        {
          name: 'mentoralm-product-theme',
          value: theme,
          url: 'http://localhost:3137',
        },
      ]);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/learn');
      await expect(page.locator('.lms-mobile-home')).toBeVisible();
      await expect(page.locator('.lms-mobile-header--home')).toBeVisible();
      await page.addStyleTag({
        content: 'nextjs-portal { display: none !important; }',
      });
      await page.screenshot({
        path: `docs/reviews/lms-auth-final/authenticated-home-${theme}.png`,
        maskColor: theme === 'dark' ? '#17243a' : '#edf3fa',
        mask: [
          page.locator('.lms-account-menu .account-avatar'),
          page.locator('.lms-mobile-header__student-name'),
        ],
      });
      await page.goto('/learn/more');
      await expect(page.locator('.lms-mobile-profile-card')).toBeVisible();
      await page.addStyleTag({
        content: 'nextjs-portal { display: none !important; }',
      });
      await page.screenshot({
        path: `docs/reviews/lms-auth-final/authenticated-more-${theme}.png`,
        maskColor: theme === 'dark' ? '#17243a' : '#edf3fa',
        mask: [
          page.locator('.lms-mobile-profile-card .account-avatar'),
          page.locator('.lms-mobile-profile-card strong'),
          page.locator('.lms-mobile-profile-card small'),
        ],
      });
    }
    await page.goto('/learn/schedule');
    await expect(
      page.getByRole('heading', { name: 'Schedule', exact: true }),
    ).toBeVisible();
    const upcoming = page.getByRole('tab', { name: /Upcoming Sessions/ });
    const past = page.getByRole('tab', { name: /Past Sessions/ });
    await expect(upcoming).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByRole('heading', { name: 'No sessions scheduled' }),
    ).toBeVisible();
    for (const theme of ['light', 'dark'] as const) {
      await context.addCookies([
        {
          name: 'mentoralm-product-theme',
          value: theme,
          url: 'http://localhost:3137',
        },
      ]);
      for (const viewport of [
        { name: 'desktop', width: 1440, height: 1000 },
        { name: 'mobile', width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.reload();
        await page.addStyleTag({
          content: 'nextjs-portal { display: none !important; }',
        });
        await expect(page.locator('.lms-shell')).toHaveAttribute(
          'data-lms-theme',
          theme,
        );
        await expect(upcoming).toHaveAttribute('aria-selected', 'true');
        if (viewport.name === 'mobile') {
          const mobileNav = page.locator('.lms-mobile-tabs');
          await expect(mobileNav).toBeVisible();
          await expect(mobileNav.getByRole('link')).toHaveCount(5);
          await expect(
            mobileNav.getByRole('link', { name: 'Schedule' }),
          ).toHaveAttribute('aria-current', 'page');
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations).toEqual([]);
        await page.screenshot({
          path: `docs/reviews/student-schedule/${viewport.name}-${theme}.png`,
          mask: [page.locator('.lms-account-menu .account-avatar')],
          maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
        });
      }
      for (const width of [320, 375, 390, 414, 430]) {
        await page.setViewportSize({ width, height: 844 });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <= innerWidth &&
              document.querySelector('.lms-student-schedule-tabs')!
                .scrollWidth <=
                document.querySelector('.lms-student-schedule-tabs')!
                  .clientWidth,
          ),
        ).toBe(true);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await upcoming.focus();
      await page.keyboard.press('ArrowRight');
      await expect(past).toHaveAttribute('aria-selected', 'true');
      await expect(
        page.getByRole('heading', { name: 'No past sessions yet' }),
      ).toBeVisible();
      await page.keyboard.press('ArrowLeft');
      await expect(upcoming).toHaveAttribute('aria-selected', 'true');
    }
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/learn$/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/learn/more');
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await expect(page).toHaveURL(/\/lms-auth\/sign-in/);
    signedIn = false;
    await waitForClerkWidget(page);
  } finally {
    if (signedIn) await signOutTestAccount(page).catch(() => {});
    await db.$disconnect();
  }
});

test('real Development signup stays unentitled, supports contacting Support and logs out', async ({
  page,
  context,
}) => {
  const { db } = await verifiedLmsTestDatabase();
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const email = `mentoralm-lms-auth-${Date.now()}+clerk_test@example.com`;
  const { clerkSetup, setupClerkTestingToken } =
    await import('@clerk/testing/playwright');
  try {
    await clerkSetup();
    await setupClerkTestingToken({ page });
    await page.goto('/lms-auth/sign-up');
    await waitForClerkWidget(page);
    await page.getByLabel('Email address').fill(email);
    await page
      .getByLabel('Password', { exact: true })
      .fill('Ephemeral-Only-Lms-Check!7341');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByText('Verify your email')).toBeVisible();
    // Clerk reserves +clerk_test email addresses for OTP 424242; no email is sent.
    const codes = page.locator('input[inputmode="numeric"]');
    if ((await codes.count()) === 6)
      for (let i = 0; i < 6; i++) await codes.nth(i).fill('424242'[i]);
    else await codes.first().fill('424242');
    const verify = page.getByRole('button', { name: /verify|continue/i });
    if ((await verify.count()) && (await verify.first().isVisible()))
      await verify.first().click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.locator('.lms-shell')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'No courses yet' }),
    ).toBeVisible();
    await page.goto('/learn/schedule');
    await expect(
      page.getByRole('heading', { name: 'No sessions scheduled' }),
    ).toBeVisible();
    await expect(
      page.getByText('Stay tuned! Your schedule will be posted soon.'),
    ).toBeVisible();
    await page.goto('/learn');
    const users = (
      await clerk.users.getUserList({ emailAddress: [email], limit: 2 })
    ).data;
    expect(users).toHaveLength(1);
    const actor = await db.user.findUniqueOrThrow({
      where: { clerkUserId: users[0].id },
    });
    expect(actor.lmsAccessOverride).toBeNull();
    expect(await db.enrollment.count({ where: { userId: actor.id } })).toBe(0);
    expect(
      await db.batchMembership.count({ where: { userId: actor.id } }),
    ).toBe(0);
    expect(
      (await context.request.get('/api/lms/account/profile')).status(),
    ).toBe(403);
    const privateCourse = await db.course.findFirst({
      where: { published: true },
      select: { id: true },
    });
    if (process.env.MOBILE_ACCEPTANCE_MODE === '1' && privateCourse) {
      await page.goto(`/learn/courses/${privateCourse.id}`);
      await expect(
        page.getByRole('heading', { name: 'Learning access unavailable' }),
      ).toBeVisible();
      await page.goto('/learn');
      await page.goto('/dashboard');
      await expect(page).toHaveURL(/\/learn$/);
      await page.goto('/dashboard/programs');
      await expect(page).toHaveURL('/dashboard/programs');
      await expect(
        page.getByRole('heading', { name: 'My Programs', exact: true }),
      ).toBeVisible();
      await page.goto('/learn');
    }
    await expect(
      page.getByRole('link', { name: 'Contact Support' }).first(),
    ).toHaveAttribute('href', '/dashboard/support');
    await page.goto('/lms-auth/sign-in');
    await expect(page).toHaveURL(/\/learn$/);
    await expect(
      page.getByRole('heading', { name: 'No courses yet' }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/learn/more');
    await expect(
      page.getByRole('heading', { name: 'Learning access unavailable' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/lms-auth\/sign-in/);
    await waitForClerkWidget(page);
    await expect(page.getByLabel('Email address')).toBeVisible();
    expect(
      (await context.request.get('/api/lms/account/profile')).status(),
    ).toBe(401);
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await page.getByText('Forgot password?', { exact: true }).click();
    await expect(
      page.getByText('Reset your password', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Reset your password', exact: true })
      .click();
    await expect(
      page.locator('input[inputmode="numeric"]').first(),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/^\/lms-auth\/sign-in/);
  } finally {
    // Cleanup only the unique test identity, never the owner or another existing user.
    const users = (
      await clerk.users.getUserList({ emailAddress: [email], limit: 2 })
    ).data;
    for (const user of users) {
      if (user.emailAddresses.some((e) => e.emailAddress === email)) {
        const actor = await db.user.findUnique({
          where: { clerkUserId: user.id },
        });
        if (actor)
          await db.supportTicket.deleteMany({ where: { userId: actor.id } });
        await db.user.deleteMany({ where: { clerkUserId: user.id } });
        await clerk.users.deleteUser(user.id);
      }
    }
    await db.$disconnect();
  }
});
