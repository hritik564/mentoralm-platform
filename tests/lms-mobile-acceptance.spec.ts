import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { createClerkClient } from '@clerk/backend';
import { expect, test } from '@playwright/test';
import { signInTestAccount, signOutTestAccount } from './helpers/clerk-session';
import { verifiedLmsTestDatabase } from './helpers/mobile-acceptance-database';

test('authenticated synthetic Development student mobile LMS visual acceptance', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const owner = process.env.LMS_UI_OWNER;
  if (!owner?.startsWith('user_'))
    throw Error(
      'LMS_UI_OWNER must identify the existing synthetic Development student.',
    );
  const { db } = await verifiedLmsTestDatabase();
  let signedIn = false;
  const review = 'docs/reviews/mobile-lms-release';
  try {
    const { clerkSetup, setupClerkTestingToken } =
      await import('@clerk/testing/playwright');
    await clerkSetup();
    await setupClerkTestingToken({ page });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sign-in');
    await signInTestAccount(page, owner);
    signedIn = true;
    const clerk = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    const clerkUser = await clerk.users.getUser(owner);
    const expectedName = clerkUser.fullName || clerkUser.username;
    expect(expectedName).toBeTruthy();
    await page.goto('/sign-in');
    await expect(page).toHaveURL(/\/learn$/);
    await page.goto('/learn');
    await expect(page.locator('.lms-shell')).toBeVisible();
    const actor = await db.user.findUniqueOrThrow({
      where: { clerkUserId: owner },
      select: { id: true, role: true, lmsAccessOverride: true },
    });
    expect(actor.role).toBe('STUDENT');
    expect(actor.lmsAccessOverride).toBe('ENABLED');
    expect(await db.enrollment.count({ where: { userId: actor.id } })).toBe(1);
    expect(
      await db.batchMembership.count({ where: { userId: actor.id } }),
    ).toBe(0);
    expect(
      (await page.context().request.get('/api/lms/account/profile')).status(),
    ).toBe(200);
    await mkdir(review, { recursive: true });

    const screens = [
      { name: 'home', path: '/learn', mobileTitle: null },
      { name: 'learn', path: '/learn/lectures', mobileTitle: 'Learn' },
      { name: 'schedule', path: '/learn/schedule', mobileTitle: 'Schedule' },
      { name: 'help', path: '/learn/support', mobileTitle: 'Help' },
      { name: 'more', path: '/learn/more', mobileTitle: 'More' },
    ];
    const tabs = [
      ['Home', '/learn'],
      ['Learn', '/learn/lectures'],
      ['Schedule', '/learn/schedule'],
      ['Help', '/learn/support'],
      ['More', '/learn/more'],
    ] as const;
    for (const width of [375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const screen of screens) {
        await page.goto(screen.path);
        const shell = page.locator('.lms-shell');
        await expect(shell).toBeVisible();
        const mobileHeader = page.locator('.lms-mobile-header');
        await expect(mobileHeader).toBeVisible();
        await expect(mobileHeader.locator('.brand')).toHaveCount(0);
        const accountTrigger = mobileHeader.getByRole('button', {
          name: /Open account menu for/,
        });
        await expect(accountTrigger).toBeVisible();
        if (screen.name === 'home' && width === 375) {
          await accountTrigger.click();
          await expect(
            mobileHeader.getByRole('link', { name: 'Profile', exact: true }),
          ).toBeVisible();
          await page.keyboard.press('Escape');
        }
        if (screen.mobileTitle)
          await expect(mobileHeader.locator('h1')).toHaveText(
            screen.mobileTitle,
          );
        if (screen.name === 'home') {
          await expect(
            page.getByRole('heading', { name: 'Continue Learning' }),
          ).toBeVisible();
          await expect(
            page
              .locator('.lms-mobile-home')
              .getByText('Synthetic Mobile Acceptance Course', { exact: true }),
          ).toBeVisible();
          await expect(
            page.locator('.lms-mobile-header__title h1'),
          ).toContainText(expectedName!);
        }
        if (screen.name === 'learn') {
          await expect(
            page.getByRole('heading', {
              name: 'Synthetic Mobile Acceptance Course',
            }),
          ).toBeVisible();
          await expect(
            page.getByRole('heading', { name: 'Sessions' }),
          ).toBeVisible();
        }
        if (screen.name === 'schedule') {
          const upcomingTab = page.getByRole('tab', {
            name: /Upcoming Sessions/,
          });
          const pastTab = page.getByRole('tab', { name: /Past Sessions/ });
          await expect(upcomingTab).toHaveAttribute('aria-selected', 'true');
          await expect(
            page.getByRole('heading', { name: 'No sessions scheduled' }),
          ).toBeVisible();
          await expect(
            page.getByText('Stay tuned! Your schedule will be posted soon.'),
          ).toBeVisible();
          await upcomingTab.focus();
          await page.keyboard.press('ArrowRight');
          await expect(pastTab).toHaveAttribute('aria-selected', 'true');
          await expect(
            page.getByRole('heading', { name: 'No past sessions yet' }),
          ).toBeVisible();
          await expect(
            page.getByText('Your completed sessions will appear here.'),
          ).toBeVisible();
          await page.keyboard.press('ArrowLeft');
          await expect(upcomingTab).toHaveAttribute('aria-selected', 'true');
        }
        if (screen.name === 'more')
          await expect(
            page.getByRole('heading', { name: 'Settings & Account' }),
          ).toBeVisible();
        const notifications = page.getByRole('button', {
          name: 'Notifications unavailable',
        });
        await expect(notifications).toBeDisabled();
        const navigation = page.getByRole('navigation', {
          name: 'Student navigation',
        });
        await expect(navigation.getByRole('link')).toHaveCount(5);
        for (const [label, href] of tabs)
          await expect(
            navigation.getByRole('link', { name: label }),
          ).toHaveAttribute('href', href);
        const themeButton = page
          .locator('.lms-mobile-header')
          .getByRole('button', { name: 'Dark mode' });
        for (const theme of ['light', 'dark'] as const) {
          if ((await shell.getAttribute('data-lms-theme')) !== theme)
            await themeButton.click();
          await expect(shell).toHaveAttribute('data-lms-theme', theme);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
          const axe = await new AxeBuilder({ page })
            .include('.lms-shell')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze();
          expect(axe.violations.map(({ id }) => id)).toEqual([]);
          await page.evaluate(() => {
            document.documentElement.style.scrollBehavior = 'auto';
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            return document.fonts.ready;
          });
          await page.screenshot({
            path: `${review}/${screen.name}-${width}-${theme}.png`,
            mask: [page.locator('.lms-account-menu .account-avatar')],
            maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
          });
        }
        const navPadding = await page
          .locator('.lms-mobile-tabs')
          .evaluate((node) => getComputedStyle(node).paddingBottom);
        expect(navPadding).toContain('px');
      }
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/learn');
    await expect(
      page.getByRole('complementary', { name: 'Student navigation' }),
    ).toBeVisible();
    await expect(page.locator('.lms-mobile-tabs')).toBeHidden();
    await expect(
      page
        .locator('.lms-b-card[aria-labelledby="lms-b-courses-title"]')
        .getByText('Synthetic Mobile Acceptance Course', { exact: true }),
    ).toBeVisible();
    await mkdir('docs/reviews/student-schedule', { recursive: true });
    await page.goto('/learn/schedule');
    for (const theme of ['light', 'dark'] as const) {
      await page.context().addCookies([
        {
          name: 'mentoralm-product-theme',
          value: theme,
          url: 'http://localhost:3137',
        },
      ]);
      await page.reload();
      await expect(page.locator('.lms-shell')).toHaveAttribute(
        'data-lms-theme',
        theme,
      );
      await expect(
        page.getByRole('heading', { name: 'No sessions scheduled' }),
      ).toBeVisible();
      await page.screenshot({
        path: `docs/reviews/student-schedule/desktop-${theme}.png`,
        mask: [page.locator('.lms-account-menu .account-avatar')],
        maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
      });
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/learn');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 414, height: 844 });
    await page.goto('/learn');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 430, height: 844 });
    await page.goto('/learn');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const course = await db.course.findFirstOrThrow({
      where: { published: true },
      select: { id: true },
    });
    const session = await db.section.findFirstOrThrow({
      where: { courseId: course.id, published: true },
      select: { id: true, title: true },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/learn/courses/${course.id}/sessions/${session.id}`);
    await expect(
      page.getByRole('heading', { name: session.title }),
    ).toBeVisible();
    await expect(page.locator('.lms-mobile-tabs')).toHaveCount(0);
  } finally {
    if (signedIn) await signOutTestAccount(page).catch(() => {});
    await db.$disconnect();
  }
});
