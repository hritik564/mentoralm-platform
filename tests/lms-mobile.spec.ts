import { mkdir } from 'node:fs/promises';
import { loadEnvConfig } from '@next/env';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signInTestAccount, signOutTestAccount } from './helpers/clerk-session';
import { localSeedUrl, verifyDatabase } from '../scripts/lms-owner/safety';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { enrollmentAccessWhere } from '../src/lib/lms/enrollment-access';
import { entitledStudentWhere } from '../src/lib/lms/entitlement';

loadEnvConfig(process.cwd(), true);

test('authenticated student LMS consolidation across desktop, tablet and mobile', async ({
  page,
}) => {
  test.setTimeout(300_000);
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
  const screenshots = 'docs/reviews/mobile-student-lms-correction';
  const goto = async (path: string) => {
    await page.goto(path);
    await page
      .addStyleTag({
        content: 'nextjs-portal { display: none !important; }',
      })
      .catch(() => {});
  };
  const scanAxe = async () => {
    const result = await new AxeBuilder({ page })
      .include('.lms-shell')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    if (result.violations.length)
      console.error(
        'LMS accessibility violations:',
        JSON.stringify(
          result.violations.map(({ id, nodes }) => ({
            id,
            nodes: nodes.map(({ target, failureSummary }) => ({
              target,
              failureSummary,
            })),
          })),
        ),
      );
    expect(
      result.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    ).toEqual([]);
  };
  const setTheme = async (theme: 'light' | 'dark') => {
    const shell = page.locator('.lms-shell');
    if ((await shell.getAttribute('data-lms-theme')) !== theme)
      await page.getByRole('button', { name: 'Dark mode' }).click();
    await expect(shell).toHaveAttribute('data-lms-theme', theme);
  };
  const capture = async (
    name: string,
    theme: 'light' | 'dark',
    runAxe = true,
  ) => {
    await setTheme(theme);
    if (runAxe) await scanAxe();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return document.fonts.ready;
    });
    await page.screenshot({
      path: `${screenshots}/${name}-${theme}.png`,
      fullPage: (page.viewportSize()?.width || 0) <= 700,
      mask: [
        page.locator('.lms-account-menu .account-avatar'),
        page.locator('.lms-mobile-greeting h1'),
        page.locator('.lms-mobile-header__title h1'),
        page.locator('.lms-mobile-profile-card strong'),
        page.locator('.lms-mobile-profile-card small'),
        page.locator('.lms-identity'),
        page.locator('.lms-support-list'),
      ],
      maskColor: theme === 'dark' ? '#1b293f' : '#f2f7fc',
      style:
        'nextjs-portal { display: none !important; } .lms-account-menu img { visibility: hidden !important; }',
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
    const courses = await db.course.findMany({
      where: {
        published: true,
        enrollments: {
          some: {
            ...enrollmentAccessWhere(),
            userId: student.id,
            user: entitledStudentWhere(student.id),
          },
        },
      },
      orderBy: { id: 'asc' },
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
    const course = courses.find((row) => row.sections.length > 0);
    if (!course?.sections[0])
      throw Error(
        'The existing Development student needs an enrolled published Course and Session fixture.',
      );
    const section = course.sections[0];
    const unauthorizedCourse = await db.course.findFirst({
      where: {
        id: { not: course.id },
        published: true,
        enrollments: { none: { userId: student.id } },
      },
      select: { id: true },
    });
    await mkdir(screenshots, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await goto('/sign-in');
    await signInTestAccount(page, owner);
    signedIn = true;

    // Dashboard contains no retired Certificates/Discussions promotion.
    await goto('/learn');
    await expect(
      page.getByRole('heading', { name: 'Continue Learning' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Certificates' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: /discussion/i }),
    ).toHaveCount(0);
    const desktopSidebar = page.getByRole('complementary', {
      name: 'Student navigation',
    });
    await expect(
      desktopSidebar.getByRole('navigation', { name: 'Learning' }),
    ).toBeVisible();
    await expect(
      desktopSidebar.getByRole('link', { name: 'Dashboard' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      desktopSidebar.getByRole('link', { name: 'Learn' }),
    ).toBeVisible();
    await expect(
      desktopSidebar.getByRole('link', { name: 'My Progress' }),
    ).toBeVisible();
    const desktopGeometry = await page.evaluate(() => {
      const sidebar = document
        .querySelector('.lms-sidebar')!
        .getBoundingClientRect();
      const workspace = document
        .querySelector('.lms-workspace')!
        .getBoundingClientRect();
      return { sidebarRight: sidebar.right, workspaceLeft: workspace.left };
    });
    expect(desktopGeometry.workspaceLeft).toBeGreaterThanOrEqual(
      desktopGeometry.sidebarRight,
    );
    await expect(
      desktopSidebar.getByRole('link', { name: 'Certificates' }),
    ).toHaveCount(0);
    await expect(
      desktopSidebar.getByRole('link', { name: 'Discussions' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-sidebar-collapsed',
      'true',
    );
    await expect(
      desktopSidebar.getByRole('link', { name: 'Learn' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await capture('desktop-navigation', 'light');
    await capture('desktop-navigation', 'dark');

    // Learn either resolves directly to the single authorized curriculum or lists authorized courses.
    await goto('/learn/lectures');
    if (courses.length === 1) {
      await expect(page).toHaveURL(new RegExp(`/learn/courses/${course.id}$`));
      await expect(
        page.getByRole('heading', { name: 'Sessions' }),
      ).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Learn' })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: course.title }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Open curriculum' }).first(),
      ).toBeVisible();
      await expect(page.locator('.lms-mobile-session-card')).toHaveCount(0);
      await page
        .getByRole('link', {
          name: new RegExp(`Open curriculum.*${course.title}`, 'i'),
        })
        .click();
      await expect(page).toHaveURL(new RegExp(`/learn/courses/${course.id}$`));
    }
    await expect(
      page.getByRole('heading', { name: course.title }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
    await expect(page.locator('.lms-b-session')).toHaveCount(
      course.sections.length,
    );
    await expect(
      page.locator('.lms-b-session .lms-b-open-session'),
    ).toHaveCount(course.sections.length);
    await expect(page.getByRole('searchbox', { name: /lecture/i })).toHaveCount(
      0,
    );
    await expect(page.getByRole('heading', { name: 'Recordings' })).toHaveCount(
      0,
    );
    const firstSession = page.locator('.lms-b-session').first();
    const summary = firstSession.locator('summary');
    await expect(firstSession).toHaveAttribute('open', '');
    await summary.click();
    await expect(firstSession).not.toHaveAttribute('open');
    await summary.click();
    await expect(firstSession).toHaveAttribute('open', '');
    await capture('desktop-learn', 'light');
    await capture('desktop-learn', 'dark');

    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(
      page.getByRole('complementary', { name: 'Student navigation' }),
    ).toBeVisible();
    await expect(page.locator('.lms-workspace')).toHaveCSS('min-width', '0px');

    // Mobile shell uses the five approved destinations and no branded/drawer header.
    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn');
    const mobileNav = page.getByRole('navigation', {
      name: 'Student navigation',
    });
    await expect(mobileNav.getByRole('link')).toHaveCount(5);
    for (const [label, href] of [
      ['Home', '/learn'],
      ['Learn', '/learn/lectures'],
      ['Schedule', '/learn/schedule'],
      ['Help', '/learn/support'],
      ['More', '/learn/more'],
    ]) {
      const link = mobileNav.getByRole('link', { name: label });
      await expect(link).toHaveAttribute(
        'href',
        new RegExp(`${href.replaceAll('/', '\\/')}$`),
      );
    }
    await expect(mobileNav.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('.lms-mobile-header')).toBeVisible();
    await expect(page.locator('.lms-mobile-header .brand')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Open navigation' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Notifications unavailable' }),
    ).toBeDisabled();
    await expect(page.locator('.lms-mobile-header__title h1')).not.toBeEmpty();
    const signedInName = await page.evaluate(() => {
      const clerk = (
        window as unknown as {
          Clerk?: {
            user?: { fullName?: string | null; username?: string | null };
          };
        }
      ).Clerk;
      return clerk?.user?.fullName || clerk?.user?.username || null;
    });
    expect(signedInName).toBeTruthy();
    await expect(page.locator('.lms-mobile-header__title h1')).toContainText(
      signedInName!,
    );
    await expect(page.locator('.lms-sidebar')).toBeHidden();
    await capture('mobile-home', 'light');
    await capture('mobile-home', 'dark');

    await mobileNav.getByRole('link', { name: 'Learn' }).click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'dark',
    );
    await expect(page).toHaveURL(
      new RegExp(`/learn/courses/${course.id}$|/learn/lectures$`),
    );
    await expect(
      mobileNav.getByRole('link', { name: 'Learn' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.lms-mobile-header h1')).toHaveText('Learn');
    await capture('mobile-learn', 'light');
    await capture('mobile-learn', 'dark');

    await mobileNav.getByRole('link', { name: 'Schedule' }).click();
    await expect(page).toHaveURL(/\/learn\/schedule$/);
    await expect(
      mobileNav.getByRole('link', { name: 'Schedule' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.lms-mobile-header h1')).toHaveText('Schedule');
    await capture('mobile-schedule', 'light');
    await capture('mobile-schedule', 'dark');

    await mobileNav.getByRole('link', { name: 'Help' }).click();
    await expect(page).toHaveURL(/\/learn\/support$/);
    await expect(mobileNav.getByRole('link', { name: 'Help' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('.lms-mobile-header h1')).toHaveText('Help');
    await capture('mobile-help', 'light');
    await capture('mobile-help', 'dark');

    await mobileNav.getByRole('link', { name: 'More' }).click();
    await expect(page).toHaveURL(/\/learn\/more$/);
    await expect(mobileNav.getByRole('link', { name: 'More' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Settings & Account')).toBeVisible();
    const moreLinks = page.getByRole('navigation', {
      name: 'More learning destinations',
    });
    for (const label of [
      'Assignments',
      'Assessments',
      'My Progress',
      'Resources',
      'Profile',
      'Settings',
    ])
      await expect(
        moreLinks.getByRole('link', { name: new RegExp(label) }),
      ).toBeVisible();
    await capture('mobile-more', 'light');
    await capture('mobile-more', 'dark');

    // Learn and course routes remain responsive at the requested breakpoints.
    for (const width of [320, 375, 390, 414, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await goto('/learn');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Home overflow at ${width}px`,
      ).toBe(true);
      await goto(`/learn/courses/${course.id}`);
      const overflow = await page.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
        elements: Array.from(document.querySelectorAll('body *'))
          .map((element) => ({
            element: `${element.tagName.toLowerCase()}${
              typeof element.className === 'string' && element.className
                ? `.${element.className.trim().split(/\\s+/).join('.')}`
                : ''
            }`,
            right: Math.ceil(element.getBoundingClientRect().right),
          }))
          .filter((element) => element.right > innerWidth)
          .slice(0, 10),
      }));
      expect(
        overflow.document,
        `Course overflow at ${width}px: ${JSON.stringify(overflow)}`,
      ).toBeLessThanOrEqual(width);
    }

    // Dedicated Session page order, truthfully unavailable player/resources, and generic support while session-linked tickets await schema approval.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await goto(`/learn/courses/${course.id}/sessions/${section.id}`);
    await expect(
      page.getByRole('heading', { name: section.title }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'About This Session' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Resources' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Contact Support' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Open Help Center' }),
    ).toBeVisible();
    const orderedBlocks = await page
      .locator(
        '.lms-session-heading, .lms-session-recordings, .lms-session-player-empty, .lms-session-description, .lms-session-resources, .lms-session-support, .lms-session-pagination',
      )
      .evaluateAll((nodes) => nodes.map((node) => node.classList[0]));
    expect(orderedBlocks[0]).toBe('lms-session-heading');
    expect(orderedBlocks.at(-3)).toBe('lms-session-resources');
    expect(orderedBlocks.at(-2)).toBe('lms-session-support');
    expect(orderedBlocks.at(-1)).toBe('lms-session-pagination');
    if (section.description)
      await expect(page.locator('.lms-session-description__copy')).toHaveText(
        section.description,
      );
    else
      await expect(page.locator('.lms-session-description__copy')).toHaveText(
        'Not available',
      );
    const recordingUnavailable = page.locator('.lms-session-player-empty');
    if (await recordingUnavailable.count())
      await expect(
        recordingUnavailable.getByRole('heading', { name: 'Not available' }),
      ).toBeVisible();
    if (course.sections[1]) {
      await page
        .getByRole('navigation', { name: 'Session navigation' })
        .getByRole('link', { name: 'Next Session' })
        .click();
      await expect(
        page.getByRole('heading', { name: course.sections[1].title }),
      ).toBeVisible();
      await page
        .getByRole('navigation', { name: 'Session navigation' })
        .getByRole('link', { name: 'Previous Session' })
        .click();
      await expect(
        page.getByRole('heading', { name: section.title }),
      ).toBeVisible();
    }
    await capture('desktop-session', 'light');
    await capture('desktop-session', 'dark');
    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await goto(`/learn/courses/${course.id}/sessions/${section.id}`);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Session overflow at ${width}px`,
      ).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(`/learn/courses/${course.id}/sessions/${section.id}`);
    await expect(page.locator('.lms-mobile-tabs')).toHaveCount(0);
    await capture('mobile-session', 'light');
    await capture('mobile-session', 'dark');
    await page.getByRole('link', { name: 'Open Help Center' }).click();
    await expect(
      page.getByRole('heading', { name: 'Help Center' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Raise a Ticket' }),
    ).toBeVisible();
    await capture('session-support-entry', 'light');
    await capture('session-support-entry', 'dark');

    await page.setViewportSize({ width: 1440, height: 1000 });
    await goto('/learn/support');
    await expect(
      page.getByRole('heading', { name: 'Help Center' }),
    ).toBeVisible();
    await capture('desktop-support', 'light');
    await capture('desktop-support', 'dark');
    await goto('/learn/progress');
    await expect(
      page.getByRole('heading', { name: 'My Progress' }),
    ).toBeVisible();
    for (const heading of [
      'Course Progress',
      'Attendance',
      'Sessions',
      'Assignments',
      'Assessments',
      'Needs Your Attention',
    ])
      await expect(
        page.locator('.lms-progress-section > header h2').getByText(heading),
      ).toBeVisible();
    await expect(
      page
        .locator(
          '.lms-progress-section[aria-labelledby="progress-assignments-title"] .lms-progress-metric',
        )
        .last()
        .locator('strong'),
    ).toHaveText('Not available');
    await expect(
      page
        .locator(
          '.lms-progress-section[aria-labelledby="progress-assessments-title"] .lms-progress-metric',
        )
        .last()
        .locator('strong'),
    ).toHaveText(
      /^(No scores yet|Awaiting review|No score available|\d+(?:\.\d+)?%)$/,
    );
    for (const courseRow of courses)
      await expect(
        page.getByRole('link', { name: courseRow.title }),
      ).toBeVisible();
    await capture('desktop-progress', 'light');
    await capture('desktop-progress', 'dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn/progress');
    await capture('mobile-progress', 'light');
    await capture('mobile-progress', 'dark');

    // Legacy student-facing entry points resolve safely without deleting records or Admin tools.
    for (const legacy of [
      '/learn/certificates',
      '/learn/discussions',
      '/learn/discussions/old-thread',
    ]) {
      await goto(legacy);
      await expect(page).toHaveURL(/\/learn$/);
      await expect(
        page.getByRole('heading', { name: /certificate|discussion/i }),
      ).toHaveCount(0);
    }
    if (unauthorizedCourse) {
      await goto(`/learn/courses/${unauthorizedCourse.id}`);
      await expect(
        page.getByRole('heading', { name: 'Course not available' }),
      ).toBeVisible();
    }
    await scanAxe();
    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/learn');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const logoutDialog = page.getByRole('dialog', {
      name: 'Student navigation',
    });
    await logoutDialog.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/(?:lms-auth\/)?sign-in(?:\/|\?|$)/);
    signedIn = false;
  } finally {
    if (signedIn) await signOutTestAccount(page).catch(() => {});
    await db.$disconnect();
  }
});
