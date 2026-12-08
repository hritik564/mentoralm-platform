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
  const clerkBrowserSignals: string[] = [];
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    if (/clerk/i.test(url.hostname))
      clerkBrowserSignals.push(
        `${request.resourceType()} ${request.method()} ${url.hostname}${url.pathname}: ${request.failure()?.errorText || 'request failed'}`,
      );
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (/clerk/i.test(url.hostname) && response.status() >= 400)
      clerkBrowserSignals.push(
        `${response.request().resourceType()} ${url.hostname}${url.pathname}: HTTP ${response.status()}`,
      );
  });
  page.on('console', (message) => {
    if (message.type() === 'error')
      clerkBrowserSignals.push('browser console emitted an error');
  });
  const owner = process.env.LMS_UI_OWNER;
  if (!owner?.startsWith('user_'))
    throw Error(
      'LMS_UI_OWNER must identify the existing synthetic Development student.',
    );
  const { db } = await verifiedLmsTestDatabase();
  let signedIn = false;
  const review = 'docs/reviews/student-lms-six-corrections';
  const goto = async (path: string) => {
    await page.goto(path);
    // Keep the Next.js development indicator from intercepting sidebar controls
    // or appearing in genuine application screenshots.
    await page.addStyleTag({
      content: 'nextjs-portal { display: none !important; }',
    });
  };
  try {
    const { clerkSetup, setupClerkTestingToken } =
      await import('@clerk/testing/playwright');
    await clerkSetup();
    await setupClerkTestingToken({ page });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/lms-auth/sign-in?redirect_url=%2Flearn');
    try {
      await signInTestAccount(page, owner);
    } catch (error) {
      const pathname = (() => {
        try {
          return new URL(page.url()).pathname;
        } catch {
          return 'unavailable';
        }
      })();
      console.error(
        'Sanitized Clerk sign-in diagnostics:',
        JSON.stringify({
          pathname,
          signals: [...new Set(clerkBrowserSignals)],
        }),
      );
      throw error;
    }
    signedIn = true;
    const clerk = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    const clerkUser = await clerk.users.getUser(owner);
    const expectedName = clerkUser.fullName || clerkUser.username;
    expect(expectedName).toBeTruthy();
    await page.goto('/lms-auth/sign-in');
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
    for (const width of [320, 375, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const screen of screens) {
        await goto(screen.path);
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
          const name = page.locator('.lms-mobile-header__student-name');
          const previousName = await name.textContent();
          await name.evaluate((node) => {
            node.textContent =
              'Alexandria Development Learner With A Long Display Name';
          });
          const longNameLayout = await page.evaluate(() => {
            const header = document.querySelector('.lms-mobile-header')!;
            const title = document.querySelector('.lms-mobile-header__title')!;
            const heading = title.querySelector('h1')!;
            return {
              pageFits: document.documentElement.scrollWidth <= innerWidth,
              titleFits: heading.getBoundingClientRect().right <= innerWidth,
              headerHeight: header.getBoundingClientRect().height,
              titleWidth: heading.getBoundingClientRect().width,
              headingHeight: heading.getBoundingClientRect().height,
              actionWidth: document
                .querySelector('.lms-mobile-header__actions')!
                .getBoundingClientRect().width,
            };
          });
          expect(longNameLayout.pageFits).toBe(true);
          expect(longNameLayout.titleFits).toBe(true);
          expect(longNameLayout.headerHeight).toBeLessThanOrEqual(200);
          await name.evaluate((node, value) => {
            node.textContent = value;
          }, previousName);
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
        if (screen.name === 'more') {
          await expect(
            page.getByRole('heading', { name: 'Settings & Account' }),
          ).toBeVisible();
          const profileCard = page.locator('.lms-mobile-profile-card');
          const avatar = profileCard.locator(':scope > .account-avatar');
          await expect(avatar).toBeVisible();
          const avatarLayout = await avatar.evaluate((node) => {
            const image = node.querySelector('img');
            const box = node.getBoundingClientRect();
            return {
              width: box.width,
              height: box.height,
              borderRadius: getComputedStyle(node).borderRadius,
              imageFit: image ? getComputedStyle(image).objectFit : null,
              imageWidth: image?.getBoundingClientRect().width ?? null,
              imageHeight: image?.getBoundingClientRect().height ?? null,
              cardFits: node.parentElement!.scrollWidth <= innerWidth,
            };
          });
          expect(
            Math.abs(avatarLayout.width - avatarLayout.height),
          ).toBeLessThan(1);
          expect(avatarLayout.borderRadius).toBe('50%');
          expect(avatarLayout.cardFits).toBe(true);
          if (avatarLayout.imageFit) {
            expect(avatarLayout.imageFit).toBe('cover');
            expect(avatarLayout.imageWidth).toBe(avatarLayout.imageHeight);
          }
          const settingsIcon = page
            .getByRole('link', { name: 'Settings' })
            .locator('svg path');
          await expect(settingsIcon).toBeVisible();
          const iconGeometry = await settingsIcon.evaluate((node) => {
            const bounds = (node as SVGGraphicsElement).getBBox();
            return { width: bounds.width, height: bounds.height };
          });
          expect(iconGeometry.width).toBeGreaterThan(0);
          expect(iconGeometry.height).toBeGreaterThan(0);
          const profileName = profileCard.locator('strong');
          const profileEmail = profileCard.locator('small');
          const originalName = await profileName.textContent();
          const originalEmail = await profileEmail.textContent();
          await profileName.evaluate((node) => {
            node.textContent =
              'Alexandria Development Learner With An Extra Long Name';
          });
          await profileEmail.evaluate((node) => {
            node.textContent =
              'alexandria.development.learner.with.a.long.email@example.invalid';
          });
          const profileFits = await profileCard.evaluate(
            (node) => node.scrollWidth <= node.clientWidth,
          );
          expect(profileFits).toBe(true);
          await profileName.evaluate((node, value) => {
            node.textContent = value;
          }, originalName);
          await profileEmail.evaluate((node, value) => {
            node.textContent = value;
          }, originalEmail);
        }
        const notifications = page.getByRole('button', {
          name: 'Notifications unavailable',
        });
        await expect(notifications).toBeDisabled();
        const navigation = page.getByRole('navigation', {
          name: 'Student navigation',
        });
        await expect(navigation.getByRole('link')).toHaveCount(5);
        for (const [label, href] of tabs) {
          await expect(
            navigation.getByRole('link', { name: label }),
          ).toHaveAttribute('href', href);
          await expect(
            navigation.getByRole('link', { name: label }).locator('svg'),
          ).toHaveCSS('width', '20px');
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        if (width === 390) {
          const themeButton = page
            .locator('.lms-mobile-header')
            .getByRole('button', { name: 'Dark mode' });
          if (screen.name === 'home') {
            const initialPressed =
              await themeButton.getAttribute('aria-pressed');
            await themeButton.click();
            const toggledTheme = initialPressed === 'true' ? 'light' : 'dark';
            await expect(themeButton).toHaveAttribute(
              'aria-pressed',
              toggledTheme === 'dark' ? 'true' : 'false',
            );
            await expect(shell).toHaveAttribute('data-lms-theme', toggledTheme);
          }
          for (const theme of ['light', 'dark'] as const) {
            await page.context().addCookies([
              {
                name: 'mentoralm-product-theme',
                value: theme,
                url: 'http://localhost:3137',
              },
            ]);
            await page.reload();
            await page.addStyleTag({
              content: 'nextjs-portal { display: none !important; }',
            });
            await expect(shell).toHaveAttribute('data-lms-theme', theme);
            await expect(themeButton).toHaveAttribute(
              'aria-pressed',
              theme === 'dark' ? 'true' : 'false',
            );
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
              mask: [
                page.locator('.lms-account-menu .account-avatar'),
                page.locator('.lms-mobile-header__student-name'),
                page.locator('.lms-mobile-profile-card .account-avatar'),
                page.locator('.lms-mobile-profile-card strong'),
                page.locator('.lms-mobile-profile-card small'),
              ],
              maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
            });
          }
        }
        const navPadding = await page
          .locator('.lms-mobile-tabs')
          .evaluate((node) => getComputedStyle(node).paddingBottom);
        expect(navPadding).toContain('px');
      }
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.context().addCookies([
      {
        name: 'mentoralm-product-theme',
        value: 'light',
        url: 'http://localhost:3137',
      },
    ]);
    await goto('/learn');
    await expect(
      page.getByRole('complementary', { name: 'Student navigation' }),
    ).toBeVisible();
    await expect(page.locator('.lms-mobile-tabs')).toBeHidden();
    await expect(
      page
        .locator('.lms-b-card[aria-labelledby="lms-b-courses-title"]')
        .getByText('Synthetic Mobile Acceptance Course', { exact: true }),
    ).toBeVisible();
    const sidebar = page.getByRole('complementary', {
      name: 'Student navigation',
    });
    const brand = sidebar.locator('.lms-sidebar__brand');
    await expect(brand).toBeVisible();
    await page.screenshot({
      path: `${review}/desktop-home-light-expanded.png`,
      mask: [page.locator('.lms-account-menu .account-avatar')],
      maskColor: '#f2f7fc',
    });
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-sidebar-collapsed',
      'true',
    );
    await expect(brand).toBeHidden();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'light',
    );
    await page.screenshot({
      path: `${review}/desktop-home-light-collapsed.png`,
      mask: [page.locator('.lms-account-menu .account-avatar')],
      maskColor: '#f2f7fc',
    });
    const desktopThemeToggle = page.getByRole('button', { name: 'Dark mode' });
    await desktopThemeToggle.click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'dark',
    );
    await page.screenshot({
      path: `${review}/desktop-home-dark-collapsed.png`,
      mask: [page.locator('.lms-account-menu .account-avatar')],
      maskColor: '#1b293f',
    });
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(brand).toBeVisible();
    await page.screenshot({
      path: `${review}/desktop-home-dark-expanded.png`,
      mask: [page.locator('.lms-account-menu .account-avatar')],
      maskColor: '#1b293f',
    });
    await mkdir('docs/reviews/student-schedule', { recursive: true });
    await goto('/learn/schedule');
    for (const theme of ['light', 'dark'] as const) {
      await page.context().addCookies([
        {
          name: 'mentoralm-product-theme',
          value: theme,
          url: 'http://localhost:3137',
        },
      ]);
      await page.reload();
      await page.addStyleTag({
        content: 'nextjs-portal { display: none !important; }',
      });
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
    const course = await db.course.findFirstOrThrow({
      where: { published: true },
      select: { id: true },
    });
    const session = await db.section.findFirstOrThrow({
      where: { courseId: course.id, published: true },
      select: { id: true, title: true },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(`/learn/courses/${course.id}/sessions/${session.id}`);
    await expect(
      page.getByRole('heading', { name: session.title }),
    ).toBeVisible();
    await expect(page.locator('.lms-mobile-tabs')).toHaveCount(0);
  } finally {
    if (signedIn) await signOutTestAccount(page).catch(() => {});
    await db.$disconnect();
  }
});
