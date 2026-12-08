import { test, expect } from '@playwright/test';
import { loadEnvConfig } from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { localSeedUrl, verifyDatabase } from '../scripts/lms-owner/safety';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import {
  adminPathPermission,
  adminPermissions,
} from '../src/lib/admin/permissions';

loadEnvConfig(process.cwd(), true);

test('Existing Development Admin Dashboard light and dark visual review', async ({
  page,
  context,
}) => {
  const url = localSeedUrl(process.env);
  const previewBaseURL =
    process.env.ADMIN_VISUAL_BASE_URL || 'http://127.0.0.1:3001';
  const owner = process.env.ADMIN_UI_OWNER;
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }, { schema: 'public' }),
  });
  let users: Awaited<ReturnType<typeof clerk.users.getUser>>[];
  let sessionId: string | undefined;
  let tokenId: string | undefined;
  try {
    await verifyDatabase(db);
    if (owner) {
      users = owner.startsWith('user_')
        ? [await clerk.users.getUser(owner)]
        : (await clerk.users.getUserList({ emailAddress: [owner], limit: 2 }))
            .data;
    } else {
      const candidates = await db.userRoleAssignment.findMany({
        where: {
          role: 'ADMIN',
          user: {
            clerkUserId: { not: '' },
            adminAuthorization: { is: { authority: 'GOVERNANCE' } },
          },
        },
        select: { user: { select: { clerkUserId: true } } },
        take: 2,
      });
      const clerkUserId = candidates[0]?.user.clerkUserId;
      if (candidates.length !== 1 || !clerkUserId) {
        throw Error(
          'Set ADMIN_UI_OWNER to the existing authorized Development Admin; automatic discovery requires exactly one Governance Admin.',
        );
      }
      users = [await clerk.users.getUser(clerkUserId)];
    }
    expect(users).toHaveLength(1);
    const actor = await db.user.findUniqueOrThrow({
      where: { clerkUserId: users[0].id },
      select: { id: true, role: true },
    });
    const adminAssignments = await db.userRoleAssignment.count({
      where: { userId: actor.id, role: 'ADMIN' },
    });
    if (actor.role !== 'ADMIN' && adminAssignments !== 1) {
      throw Error(
        'The selected existing Development identity has no authorized Admin assignment.',
      );
    }
    const policy = await db.adminAuthorization.findUnique({
      where: { userId: actor.id },
      select: { authority: true, permissions: true },
    });
    const permissions =
      policy?.authority === 'GOVERNANCE'
        ? [...adminPermissions]
        : (policy?.permissions ?? []);
    const screenshotMasks = [
      page.locator('.admin-shell table tbody'),
      page.locator('.admin-activity-list li'),
      page.locator('.admin-account'),
      page.locator('.admin-welcome-name'),
    ];

    await mkdir('docs/screenshots/admin2/premium-ui', { recursive: true });
    await context.addCookies([
      {
        name: 'mentoralm-product-theme',
        value: 'light',
        url: previewBaseURL,
      },
    ]);
    const ticket = await clerk.signInTokens.createSignInToken({
      userId: users[0].id,
      expiresInSeconds: 180,
    });
    tokenId = ticket.id;
    await page.goto('/admin-auth/sign-in');
    await page.waitForFunction(
      () =>
        !!(window as unknown as { Clerk?: { loaded: boolean } }).Clerk?.loaded,
    );
    sessionId = await page.evaluate(async (value) => {
      const clerk = (
        window as unknown as {
          Clerk: {
            client: {
              signIn: {
                create: (input: {
                  strategy: string;
                  ticket: string;
                }) => Promise<{ createdSessionId: string }>;
              };
            };
            setActive: (input: { session: string }) => Promise<void>;
          };
        }
      ).Clerk;
      const attempt = await clerk.client.signIn.create({
        strategy: 'ticket',
        ticket: value,
      });
      await clerk.setActive({ session: attempt.createdSessionId });
      return attempt.createdSessionId;
    }, ticket.token);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/admin');
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'light',
    );
    await expect(page.locator('.admin-welcome-banner h1')).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Admin navigation' }),
    ).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(
      page.locator('.admin-summary-metric > strong').first(),
    ).toHaveText(/^\d+$/);
    const masks = [
      page.locator('.admin-welcome-name'),
      page.locator('.admin-account .account-avatar'),
      page.locator('.admin-activity-list li > div'),
    ];
    const scan = async () => {
      const result = await new AxeBuilder({ page })
        .include('.admin-shell')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        result.violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map((node) => ({
            target: node.target,
            failureSummary: node.failureSummary,
          })),
        })),
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    };
    await page.evaluate(() => document.fonts.ready);
    await scan();
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/admin-dashboard-light.png',
      fullPage: true,
      mask: masks,
      maskColor: '#ffffff',
      style: 'nextjs-portal { display: none !important; }',
    });

    await page.getByRole('button', { name: 'Dark mode', exact: true }).click();
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'dark',
    );
    await expect
      .poll(() =>
        page
          .locator('.admin-card')
          .first()
          .evaluate((element) => getComputedStyle(element).backgroundColor),
      )
      .toBe('rgb(27, 41, 63)');
    await expect
      .poll(() =>
        page
          .locator('.product-button--outline[href$="classes"]')
          .evaluate((element) => getComputedStyle(element).color),
      )
      .toBe('rgb(238, 247, 255)');
    await scan();
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/admin-dashboard-dark.png',
      fullPage: true,
      mask: masks,
      maskColor: '#1b293f',
      style: 'nextjs-portal { display: none !important; }',
    });

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/admin/courses');
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'dark',
    );
    await page.getByRole('button', { name: 'Dark mode', exact: true }).click();
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'light',
    );
    await expect(page.locator('.admin-content h1').first()).toBeVisible();
    await scan();
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-d/courses-tablet-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#ffffff',
      style: 'nextjs-portal { display: none !important; }',
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/programs');
    await scan();
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-d/programs-mobile-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#ffffff',
      style: 'nextjs-portal { display: none !important; }',
    });
    await page.screenshot({
      path: 'docs/screenshots/admin2/final-blocker-resolution/admin-programs-mobile-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#ffffff',
      style: 'nextjs-portal { display: none !important; }',
    });
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto('/admin/programs');
    await scan();
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-d/programs-mobile-320-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#ffffff',
      style: 'nextjs-portal { display: none !important; }',
    });
    await page.getByRole('button', { name: 'Dark mode', exact: true }).click();
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'dark',
    );

    const routes = [
      { href: '/admin/programs', label: 'Programs', capture: true },
      { href: '/admin/courses', label: 'Courses', capture: true },
      { href: '/admin/batches', label: 'Batches', capture: true },
      { href: '/admin/learning/classes', label: 'Live Classes', capture: true },
      { href: '/admin/assignments', label: 'Assignments' },
      { href: '/admin/assessments', label: 'Assessments' },
      { href: '/admin/students', label: 'Students', capture: true },
      { href: '/admin/instructors', label: 'Instructors' },
      { href: '/admin/marketplace', label: 'Marketplace', capture: true },
      { href: '/admin/communications', label: 'Communications' },
      { href: '/admin/support', label: 'Support' },
      { href: '/admin/users', label: 'Users & Permissions' },
      { href: '/admin/settings', label: 'Settings', capture: true },
    ];
    await mkdir('docs/screenshots/admin2/checkpoint-d', { recursive: true });
    await context.addCookies([
      {
        name: 'mentoralm-product-theme',
        value: 'light',
        url: previewBaseURL,
      },
    ]);
    const captureRoutes = new Set(routes.map(({ href }) => href));
    for (const route of routes) {
      const permission = adminPathPermission(route.href);
      const hasPermission =
        permission === null || permissions.includes(permission);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(route.href);
      await expect(page.locator('.admin-shell')).toBeVisible();
      await expect(page.locator('.admin-workspace-navigation')).toHaveCount(0);
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      if (!hasPermission) {
        await expect(
          page.getByRole('heading', { name: 'Access unavailable' }),
        ).toBeVisible();
        await expect(
          page
            .getByRole('navigation', { name: 'Admin navigation' })
            .getByRole('link', { name: route.label, exact: true }),
        ).toHaveCount(0);
        continue;
      }

      await expect(page.locator('.admin-content h1').first()).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Access unavailable' }),
      ).toHaveCount(0);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      const nav = page.getByRole('navigation', { name: 'Admin navigation' });
      await expect(
        nav.getByRole('link', { name: route.label, exact: true }),
      ).toBeVisible();
      await scan();

      if (route.href === '/admin/learning/classes') {
        const batchLinkName = /^View classes/;
        const batchCount = await page
          .getByRole('link', { name: batchLinkName })
          .count();
        let openedClass = false;
        for (let index = 0; index < batchCount; index += 1) {
          if (index > 0) await page.goto(route.href);
          await page
            .getByRole('link', { name: batchLinkName })
            .nth(index)
            .click();
          await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
            timeout: 30_000,
          });
          await expect(
            page.getByRole('heading', { name: 'Today', exact: true }),
          ).toBeVisible();
          const manageLink = page
            .getByRole('link', {
              name: 'Manage class',
              exact: true,
            })
            .first();
          if (!(await manageLink.count())) continue;
          await manageLink.click();
          openedClass = true;
          await expect(
            page.getByRole('heading', { name: 'Class details' }),
          ).toBeVisible();
          await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
            timeout: 30_000,
          });
          await scan();
          const classMasks = [
            ...screenshotMasks,
            page.locator('.live-class-details > div:nth-child(4) dd'),
            page.locator('.live-class-details > div:nth-child(3) dd'),
          ];
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/manage-live-class-desktop-light.png',
            fullPage: true,
            mask: classMasks,
            maskColor: '#ffffff',
            style: 'nextjs-portal { display: none !important; }',
          });
          await context.addCookies([
            {
              name: 'mentoralm-product-theme',
              value: 'dark',
              url: previewBaseURL,
            },
          ]);
          await page.reload();
          await expect(page.locator('.admin-shell')).toHaveAttribute(
            'data-admin-theme',
            'dark',
          );
          await scan();
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/manage-live-class-desktop-dark.png',
            fullPage: true,
            mask: classMasks,
            maskColor: '#1b293f',
            style: 'nextjs-portal { display: none !important; }',
          });
          await context.addCookies([
            {
              name: 'mentoralm-product-theme',
              value: 'light',
              url: previewBaseURL,
            },
          ]);
          await page.goto(route.href);
          break;
        }
        expect(openedClass).toBe(true);
      }

      if (route.href === '/admin/assignments') {
        const quizLink = page
          .getByRole('link', { name: /^(Create|Edit) Quiz Assignment$/ })
          .first();
        if (await quizLink.count()) {
          const href = await quizLink.getAttribute('href');
          expect(href).toBeTruthy();
          await page.goto(new URL(href!, previewBaseURL).toString());
          await expect(
            page.getByRole('heading', { name: 'Session Quiz Assignment' }),
          ).toBeVisible();
          await scan();
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/quiz-builder-desktop-light.png',
            fullPage: true,
            mask: screenshotMasks,
            maskColor: '#ffffff',
            style: 'nextjs-portal { display: none !important; }',
          });
          await context.addCookies([
            {
              name: 'mentoralm-product-theme',
              value: 'dark',
              url: previewBaseURL,
            },
          ]);
          await page.reload();
          await expect(page.locator('.admin-shell')).toHaveAttribute(
            'data-admin-theme',
            'dark',
          );
          await scan();
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/quiz-builder-desktop-dark.png',
            fullPage: true,
            mask: screenshotMasks,
            maskColor: '#1b293f',
            style: 'nextjs-portal { display: none !important; }',
          });
          await page.setViewportSize({ width: 390, height: 844 });
          await page.reload();
          await expect(page.locator('.admin-shell')).toHaveAttribute(
            'data-admin-theme',
            'dark',
          );
          await scan();
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/quiz-builder-mobile-dark.png',
            fullPage: true,
            mask: screenshotMasks,
            maskColor: '#1b293f',
            style: 'nextjs-portal { display: none !important; }',
          });
          await context.addCookies([
            {
              name: 'mentoralm-product-theme',
              value: 'light',
              url: previewBaseURL,
            },
          ]);
          await page.reload();
          await expect(page.locator('.admin-shell')).toHaveAttribute(
            'data-admin-theme',
            'light',
          );
          await scan();
          await page.screenshot({
            path: 'docs/screenshots/admin2/final-blocker-resolution/quiz-builder-mobile-light.png',
            fullPage: true,
            mask: screenshotMasks,
            maskColor: '#ffffff',
            style: 'nextjs-portal { display: none !important; }',
          });
          await page.setViewportSize({ width: 1440, height: 1000 });
          await page.goto(route.href);
        }
      }

      if (
        route.href === '/admin/assignments' ||
        route.href === '/admin/assessments'
      ) {
        await expect(
          page.getByRole('link', { name: 'Open Course Builder' }),
        ).toHaveCount(0);
      }

      if (captureRoutes.has(route.href)) {
        await page.screenshot({
          path: `docs/screenshots/admin2/checkpoint-d/${route.href.replace('/admin/', '').replaceAll('/', '-')}-light.png`,
          fullPage: true,
          mask: screenshotMasks,
          maskColor: '#ffffff',
          style: 'nextjs-portal { display: none !important; }',
        });
      }

      if (route.href === '/admin/programs') {
        await page
          .getByRole('button', { name: 'Create Program', exact: true })
          .first()
          .click();
        const wizard = page.getByRole('dialog', { name: 'Create Program' });
        await expect(wizard).toBeVisible();
        await expect(
          wizard.getByRole('heading', { name: 'Program Details' }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(wizard).toHaveCount(0);

        await page
          .getByPlaceholder('Search by Program name')
          .fill('checkpoint-d-no-match');
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await expect(
          page.getByRole('heading', { name: 'No Programs found' }),
        ).toBeVisible();
        await page
          .locator('.program-directory-toolbar')
          .getByRole('button', { name: 'Clear search', exact: true })
          .click();
        await expect(
          page.getByRole('heading', { name: 'Programs', exact: true }),
        ).toBeVisible();
      }

      if (route.href === '/admin/courses') {
        await page
          .getByPlaceholder('Search title')
          .fill('checkpoint-d-no-match');
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await expect(
          page.getByText('No Courses match these filters.'),
        ).toBeVisible();
      }
    }

    await page.goto('/admin/courses');
    await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
      timeout: 30_000,
    });
    const courseLink = page.locator('table tbody tr td:first-child a').first();
    if (await courseLink.count()) {
      await courseLink.click();
      await expect(page).toHaveURL(/\/admin\/courses\/[^/?#]+/);
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      await expect(page.locator('.admin-content h1').first()).toBeVisible();
      await expect(page.locator('.admin-content h1').first()).not.toHaveText(
        'All Courses',
      );
      await expect(page.locator('.admin-workspace-navigation')).toHaveCount(0);
      await expect(
        page.locator('.course-workspace-sections > .admin-tabs'),
      ).toHaveCount(0);
      await scan();
      await page.screenshot({
        path: 'docs/screenshots/admin2/checkpoint-d/course-detail-light.png',
        fullPage: true,
        mask: [
          ...screenshotMasks,
          page.locator('.batch-registration-one-time code'),
        ],
        maskColor: '#ffffff',
        style: 'nextjs-portal { display: none !important; }',
      });
      const editSession = page
        .getByRole('link', { name: 'Open Session management' })
        .first();
      if (await editSession.count()) {
        await editSession.click();
        await expect(page).toHaveURL(
          /\/admin\/courses\/[^/?#]+\/sessions\/[^/?#]+/,
        );
        await expect(
          page.locator('.admin-session-management-page h1'),
        ).toBeVisible();
        await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
          timeout: 30_000,
        });
        await scan();
        await page.screenshot({
          path: 'docs/screenshots/admin2/checkpoint-d/session-management-light.png',
          fullPage: true,
          mask: [
            ...screenshotMasks,
            page.locator('.batch-registration-one-time code'),
          ],
          maskColor: '#ffffff',
          style: 'nextjs-portal { display: none !important; }',
        });
      }
    }

    await page.goto('/admin/batches');
    await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
      timeout: 30_000,
    });
    const batchLink = page.locator('table tbody tr td:first-child a').first();
    if (await batchLink.count()) {
      await batchLink.click();
      await expect(page).toHaveURL(/\/admin\/batches\/[^/?#]+/);
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      await expect(page.locator('.admin-content h1').first()).toBeVisible();
      await expect(page.locator('.admin-content h1').first()).not.toHaveText(
        'Batches',
      );
      await expect(page.locator('.admin-stacked-sections')).toBeVisible();
      await expect(
        page.locator('.learning-batch-context .admin-tabs'),
      ).toHaveCount(0);
      await expect(
        page.locator('.admin-session-list time').first(),
      ).toContainText(/· (UTC|[A-Za-z_]+\/[A-Za-z_+-]+)/);
      await scan();
      await page.screenshot({
        path: 'docs/screenshots/admin2/checkpoint-d/batch-detail-light.png',
        fullPage: true,
        mask: [
          ...screenshotMasks,
          page.locator('.batch-registration-one-time code'),
        ],
        maskColor: '#ffffff',
        style: 'nextjs-portal { display: none !important; }',
      });
    }

    await context.addCookies([
      {
        name: 'mentoralm-product-theme',
        value: 'dark',
        url: previewBaseURL,
      },
    ]);
    await page.goto('/admin/programs');
    await expect(page.locator('.admin-shell')).toHaveAttribute(
      'data-admin-theme',
      'dark',
    );
    for (const route of routes.filter(({ href }) => captureRoutes.has(href))) {
      const permission = adminPathPermission(route.href);
      if (permission && !permissions.includes(permission)) continue;
      await page.goto(route.href);
      await expect(page.locator('.admin-shell')).toHaveAttribute(
        'data-admin-theme',
        'dark',
      );
      await expect(page.locator('.admin-content h1').first()).toBeVisible();
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      await scan();
      await page.screenshot({
        path: `docs/screenshots/admin2/checkpoint-d/${route.href.replace('/admin/', '').replaceAll('/', '-')}-dark.png`,
        fullPage: true,
        mask: screenshotMasks,
        maskColor: '#1b293f',
        style: 'nextjs-portal { display: none !important; }',
      });
    }

    await page.goto('/admin/courses');
    await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
      timeout: 30_000,
    });
    const darkCourseLink = page
      .locator('table tbody tr td:first-child a')
      .first();
    if (await darkCourseLink.count()) {
      await darkCourseLink.click();
      await expect(page).toHaveURL(/\/admin\/courses\/[^/?#]+/);
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      await expect(page.locator('.admin-content h1').first()).not.toHaveText(
        'All Courses',
      );
      await scan();
      await page.screenshot({
        path: 'docs/screenshots/admin2/checkpoint-d/course-detail-dark.png',
        fullPage: true,
        mask: [
          ...screenshotMasks,
          page.locator('.batch-registration-one-time code'),
        ],
        maskColor: '#1b293f',
        style: 'nextjs-portal { display: none !important; }',
      });
      const darkSessionLink = page
        .getByRole('link', { name: 'Open Session management' })
        .first();
      if (await darkSessionLink.count()) {
        await darkSessionLink.click();
        await expect(page).toHaveURL(
          /\/admin\/courses\/[^/?#]+\/sessions\/[^/?#]+/,
        );
        await expect(
          page.locator('.admin-session-management-page h1'),
        ).toBeVisible();
        await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
          timeout: 30_000,
        });
        await scan();
        await page.screenshot({
          path: 'docs/screenshots/admin2/checkpoint-d/session-management-dark.png',
          fullPage: true,
          mask: [
            ...screenshotMasks,
            page.locator('.batch-registration-one-time code'),
          ],
          maskColor: '#1b293f',
          style: 'nextjs-portal { display: none !important; }',
        });
      }
    }

    await page.goto('/admin/batches');
    await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
      timeout: 30_000,
    });
    const darkBatchLink = page
      .locator('table tbody tr td:first-child a')
      .first();
    if (await darkBatchLink.count()) {
      await darkBatchLink.click();
      await expect(page).toHaveURL(/\/admin\/batches\/[^/?#]+/);
      await expect(page.getByText(/^Loading workspace/)).toHaveCount(0, {
        timeout: 30_000,
      });
      await expect(page.locator('.admin-content h1').first()).not.toHaveText(
        'Batches',
      );
      await expect(page.locator('.admin-stacked-sections')).toBeVisible();
      await expect(
        page.locator('.admin-session-list time').first(),
      ).toContainText(/· (UTC|[A-Za-z_]+\/[A-Za-z_+-]+)/);
      await scan();
      await page.screenshot({
        path: 'docs/screenshots/admin2/checkpoint-d/batch-detail-dark.png',
        fullPage: true,
        mask: [
          ...screenshotMasks,
          page.locator('.batch-registration-one-time code'),
        ],
        maskColor: '#1b293f',
        style: 'nextjs-portal { display: none !important; }',
      });
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/programs');
    if (permissions.includes('ACADEMICS_MANAGE')) {
      await expect(page.locator('.admin-content h1').first()).toBeVisible();
      await page.getByRole('button', { name: 'Open Admin navigation' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Admin navigation' }),
      ).toBeVisible();
      await expect(
        page
          .getByRole('dialog', { name: 'Admin navigation' })
          .getByRole('link', { name: 'Programs', exact: true }),
      ).toBeVisible();
      await scan();
      await page.screenshot({
        path: 'docs/screenshots/admin2/checkpoint-d/programs-mobile-dark.png',
        fullPage: true,
        mask: screenshotMasks,
        maskColor: '#1b293f',
        style: 'nextjs-portal { display: none !important; }',
      });
      await page.screenshot({
        path: 'docs/screenshots/admin2/final-blocker-resolution/admin-navigation-mobile-dark.png',
        fullPage: true,
        mask: screenshotMasks,
        maskColor: '#1b293f',
        style: 'nextjs-portal { display: none !important; }',
      });
    }
  } finally {
    if (sessionId)
      await clerk.sessions.revokeSession(sessionId).catch(() => {});
    if (tokenId)
      await clerk.signInTokens.revokeSignInToken(tokenId).catch(() => {});
    await db.$disconnect();
  }
});
