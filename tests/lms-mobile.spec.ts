import { mkdir } from 'node:fs/promises';
import { loadEnvConfig } from '@next/env';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signInTestAccount, signOutTestAccount } from './helpers/clerk-session';
import { localSeedUrl, verifyDatabase } from '../scripts/lms-owner/safety';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

loadEnvConfig(process.cwd(), true);

test('authenticated Mobile Web LMS navigation and screens', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const owner = process.env.LMS_UI_OWNER;
  if (!owner?.startsWith('user_'))
    throw Error('LMS_UI_OWNER must be the existing Development student ID.');
  const db = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: localSeedUrl(process.env) },
      { schema: 'public' },
    ),
  });
  let signedIn = false;
  const goto = async (path: string) => {
    await page.goto(path);
    await page.addStyleTag({
      content: 'nextjs-portal { display: none !important; }',
    });
  };
  try {
    await verifyDatabase(db);
    const student = await db.user.findUnique({
      where: { clerkUserId: owner },
      select: { id: true },
    });
    if (!student)
      throw Error('The selected Clerk identity has no Development LMS user.');
    const course = await db.course.findFirstOrThrow({
      where: {
        id: { startsWith: 'local_owner_' },
        enrollments: { some: { userId: student.id } },
      },
      select: {
        id: true,
        title: true,
        sections: {
          where: { published: true },
          orderBy: { position: 'asc' },
          select: { id: true, title: true, description: true },
        },
      },
    });
    const section = course.sections[0];
    if (!section)
      throw Error('The existing Development course has no published session.');
    await mkdir('docs/screenshots/admin2/mobile-lms', { recursive: true });

    await goto('/sign-in');
    await signInTestAccount(page, owner);
    signedIn = true;
    const axe = async () => {
      const result = await new AxeBuilder({ page })
        .include('.lms-shell')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        result.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map((node) => node.target),
        })),
      ).toEqual([]);
    };
    const masks = [
      page.locator('.lms-account-menu .account-avatar'),
      page.locator('.lms-mobile-home .lms-mobile-greeting h1'),
      page.locator('.lms-mobile-profile-card .account-avatar'),
      page.locator('.lms-mobile-profile-card strong'),
      page.locator('.lms-mobile-profile-card small'),
      page.locator('.lms-support-list'),
      page.locator('.lms-mobile-class-list'),
      page.locator('.lms-mobile-next-class .lms-live-featured'),
    ];
    const capture = async (
      name: string,
      theme: 'light' | 'dark',
      scan = true,
    ) => {
      const shell = page.locator('.lms-shell');
      const current = await shell.getAttribute('data-lms-theme');
      if (current !== theme)
        await page.getByRole('button', { name: 'Dark mode' }).click();
      await expect(shell).toHaveAttribute('data-lms-theme', theme);
      if (scan) await axe();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `docs/screenshots/admin2/mobile-lms/${name}-${theme}.png`,
        fullPage: true,
        mask: masks,
        maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
        style: 'nextjs-portal { display: none !important; }',
      });
    };

    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn');
    const tabs = page.getByRole('navigation', { name: 'Student navigation' });
    await expect(tabs.getByRole('link')).toHaveCount(5);
    await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('.lms-header .account-trigger')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Continue Learning' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Next Class' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'My Courses' }),
    ).toBeVisible();
    await capture('home', 'light');
    await capture('home', 'dark');
    await goto('/learn');
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'dark',
    );

    for (const [label, href] of [
      ['Learn', '/learn/lectures'],
      ['Schedule', '/learn/schedule'],
      ['Help', '/learn/support'],
      ['More', '/learn/more'],
      ['Home', '/learn'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Student navigation' })
        .getByRole('link', { name: label })
        .click();
      await expect(page).toHaveURL(
        new RegExp(`${href.replaceAll('/', '\\/')}$`),
      );
      await expect(
        page
          .getByRole('navigation', { name: 'Student navigation' })
          .getByRole('link'),
      ).toHaveCount(5);
    }

    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Home overflow at ${width}px`,
      ).toBe(true);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn/lectures');
    await expect(
      page.getByRole('heading', { name: 'My Sessions' }),
    ).toBeVisible();
    await expect(page.locator('.lms-mobile-course-heading')).toHaveCount(0);
    const sessionCards = page.locator('.lms-mobile-session-card');
    expect(await sessionCards.count()).toBeGreaterThanOrEqual(
      await db.section.count({
        where: { courseId: course.id, published: true },
      }),
    );
    const targetSession = sessionCards
      .filter({ hasText: course.title })
      .filter({ hasText: section.title });
    await expect(targetSession).toHaveCount(1);
    const viewSession = targetSession.getByRole('link', {
      name: 'View Session',
    });
    await expect(viewSession).toHaveAttribute(
      'href',
      `/learn/courses/${course.id}/sessions/${section.id}`,
    );
    await capture('learn', 'light');
    await capture('learn', 'dark');
    await viewSession.click();
    await expect(page).toHaveURL(
      new RegExp(`/learn/courses/${course.id}/sessions/${section.id}$`),
    );
    await expect(
      page.getByRole('heading', { name: section.title }),
    ).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Student navigation' }),
    ).toHaveCount(0);
    const player = page.locator('.lms-session-player-empty');
    if (await player.count()) {
      await expect(
        player.getByRole('heading', { name: 'Not available' }),
      ).toBeVisible();
    } else {
      await expect(page.locator('.lms-session-recording video')).toBeVisible();
    }
    if (section.description) {
      await expect(page.locator('.lms-session-description__copy')).toHaveText(
        section.description,
      );
    } else {
      await expect(page.locator('.lms-session-description__copy')).toHaveText(
        'Not available',
      );
    }
    const sectionIndex = course.sections.findIndex(
      (item) => item.id === section.id,
    );
    const nextSection = course.sections[sectionIndex + 1];
    if (nextSection) {
      const sessionNavigation = page.getByRole('navigation', {
        name: 'Session navigation',
      });
      await expect(
        sessionNavigation.getByRole('link', { name: 'Next Session' }),
      ).toHaveAttribute(
        'href',
        `/learn/courses/${course.id}/sessions/${nextSection.id}`,
      );
      await sessionNavigation
        .getByRole('link', { name: 'Next Session' })
        .click();
      await expect(
        page.getByRole('heading', { name: nextSection.title }),
      ).toBeVisible();
      await page
        .getByRole('navigation', { name: 'Session navigation' })
        .getByRole('link', { name: 'Previous Session' })
        .click();
      await expect(
        page.getByRole('heading', { name: section.title }),
      ).toBeVisible();
    }
    await capture('session-player', 'light');
    await capture('session-player', 'dark');

    await goto('/learn/schedule');
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Upcoming/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Completed/ }).click();
    await expect(
      page.getByRole('button', { name: /Completed/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Upcoming/ }).click();
    await capture('schedule', 'light');
    await capture('schedule', 'dark');

    await goto('/learn/support');
    await expect(
      page.getByRole('heading', { name: 'Help Center' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Raise a Ticket' }),
    ).toBeVisible();
    await capture('help-center', 'light');
    await capture('help-center', 'dark');

    await goto('/learn/more');
    await expect(
      page.getByRole('heading', { name: 'My Learning' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await capture('more', 'light');
    await capture('more', 'dark');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(
      page.getByRole('navigation', { name: 'LMS primary navigation' }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of [
      '/learn',
      '/learn/lectures',
      '/learn/schedule',
      '/learn/support',
      '/learn/more',
    ]) {
      await goto(path);
      for (const width of [320, 375, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${path} overflows at ${width}px`,
        ).toBe(true);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn/more');
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await page.waitForFunction(() => {
      const clerk = (
        window as unknown as { Clerk?: { loaded: boolean; session?: unknown } }
      ).Clerk;
      return clerk?.loaded && !clerk.session;
    });
    signedIn = false;
  } finally {
    if (signedIn) await signOutTestAccount(page).catch(() => {});
    await db.$disconnect();
  }
});
