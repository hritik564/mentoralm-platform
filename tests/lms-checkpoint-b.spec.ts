import { test, expect } from '@playwright/test';
import { loadEnvConfig } from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { localSeedUrl, verifyDatabase } from '../scripts/lms-owner/safety';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';

loadEnvConfig(process.cwd(), true);

test('Authenticated Checkpoints B/C Home, Course, Session, and Resources', async ({
  page,
}) => {
  const url = localSeedUrl(process.env);
  const owner = process.env.LMS_UI_OWNER;
  if (!owner)
    throw Error(
      'LMS_UI_OWNER must identify the existing Development student account.',
    );

  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const users = owner.startsWith('user_')
    ? [await clerk.users.getUser(owner)]
    : (await clerk.users.getUserList({ emailAddress: [owner], limit: 2 })).data;
  if (users.length !== 1)
    throw Error('Exactly one existing Development identity is required.');

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }, { schema: 'public' }),
  });
  let tokenId: string | undefined;
  let sessionId: string | undefined;
  try {
    await verifyDatabase(db);
    const actor = await db.user.findUniqueOrThrow({
      where: { clerkUserId: users[0].id },
      select: { id: true },
    });
    const course = await db.course.findFirstOrThrow({
      where: {
        id: { startsWith: 'local_owner_' },
        enrollments: { some: { userId: actor.id } },
      },
      select: {
        id: true,
        title: true,
        sections: {
          where: { published: true },
          orderBy: { position: 'asc' },
          select: {
            id: true,
            title: true,
            items: {
              where: { published: true, type: 'LESSON' },
              orderBy: { position: 'asc' },
              select: { id: true, title: true },
            },
          },
        },
      },
    });
    await mkdir('docs/screenshots/admin2/premium-ui', { recursive: true });
    await mkdir('docs/screenshots/admin2/checkpoint-c', { recursive: true });
    await mkdir('docs/screenshots/admin2/mobile-lms', { recursive: true });

    const ticket = await clerk.signInTokens.createSignInToken({
      userId: users[0].id,
      expiresInSeconds: 180,
    });
    tokenId = ticket.id;
    await page.goto('/sign-in');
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

    const axe = async () => {
      const results = await new AxeBuilder({ page })
        .include('.lms-shell')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map((issue) => ({
          id: issue.id,
          targets: issue.nodes.map((node) => node.target),
        })),
      ).toEqual([]);
    };
    const toggle = page.getByRole('button', { name: 'Dark mode', exact: true });
    const screenshotMasks = [
      page.locator('.lms-identity .account-avatar'),
      page.locator('.lms-identity > div:nth-child(2) > strong'),
      page.locator('.lms-identity b'),
      page.locator('.lms-current > strong'),
      page.locator('.lms-current > span:nth-of-type(2)'),
      page.locator('.lms-account-menu .account-avatar'),
      page.locator('.lms-welcome-name'),
    ];

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/learn');
    await expect(
      page.getByRole('heading', { name: 'Continue Learning' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Next Class' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Recordings' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'My Courses' }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Student identity' }),
    ).toBeVisible();
    await expect(page.getByText('Loading recordings…')).toHaveCount(0);
    await axe();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/lms-home-dark.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#1b293f',
      style: 'nextjs-portal { display: none !important; }',
    });
    await toggle.click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'light',
    );
    await axe();
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/lms-home-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#f2f7fc',
      style: 'nextjs-portal { display: none !important; }',
    });

    await page.goto(`/learn/courses/${course.id}`);
    await expect(
      page.getByRole('heading', { name: course.title }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
    const sessions = page.locator('.lms-b-session');
    const sessionCount = await sessions.count();
    if (sessionCount > 0) {
      const first = sessions.first();
      const summary = first.locator('summary');
      await expect(summary).toBeVisible();
      if (await first.evaluate((node) => node.hasAttribute('open'))) {
        await summary.click();
        await expect(first).not.toHaveAttribute('open', '');
      }
      await summary.click();
      await expect(first).toHaveAttribute('open', '');
      const learningLinks = first.locator('.lms-b-item-copy a');
      for (const link of await learningLinks.all()) {
        await expect(link).toBeVisible();
        await expect(link).not.toHaveAttribute('aria-disabled', 'true');
      }
    }
    await axe();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/lms-course-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#f2f7fc',
      style: 'nextjs-portal { display: none !important; }',
    });
    await toggle.click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'dark',
    );
    await axe();
    await page.screenshot({
      path: 'docs/screenshots/admin2/premium-ui/lms-course-dark.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#1b293f',
      style: 'nextjs-portal { display: none !important; }',
    });

    const section = course.sections[0];
    if (!section)
      throw Error(
        'The existing authorized Development Course has no published session.',
      );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/learn/courses/${course.id}/sessions/${section.id}`);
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
      page.getByRole('navigation', { name: 'Session navigation' }),
    ).toBeVisible();
    await expect(
      page
        .locator('.lms-session-player-empty, .lms-session-recordings video')
        .first(),
    ).toBeVisible();
    const sessionResourceLinks = page.locator(
      '.lms-session-resources .lms-learning-row a[href*="/resources/"][href$="/media"]',
    );
    if ((await sessionResourceLinks.count()) > 0) {
      const href = await sessionResourceLinks.first().getAttribute('href');
      if (!href) throw Error('A published session resource link had no URL.');
      const resourceResponse = await page.evaluate(async (path) => {
        const response = await fetch(path, { credentials: 'same-origin' });
        const result = {
          status: response.status,
          cacheControl: response.headers.get('cache-control'),
        };
        await response.body?.cancel();
        return result;
      }, href);
      expect(resourceResponse.status).toBe(200);
      expect(resourceResponse.cacheControl).toContain('private');
    }
    const recording = page.locator('.lms-session-recordings video');
    if ((await recording.count()) > 0) {
      const recordingResponse = await page.evaluate(async () => {
        const video = document.querySelector<HTMLVideoElement>(
          '.lms-session-recordings video',
        );
        const response = await fetch(video!.querySelector('source')!.src, {
          headers: { Range: 'bytes=0-15' },
          credentials: 'same-origin',
        });
        const result = {
          status: response.status,
          contentRange: response.headers.get('content-range'),
          cacheControl: response.headers.get('cache-control'),
        };
        await response.body?.cancel();
        return result;
      });
      expect(recordingResponse.status).toBe(206);
      expect(recordingResponse.contentRange).toContain('bytes');
      expect(recordingResponse.cacheControl).toContain('private');
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await axe();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-c/session-player-dark.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#1b293f',
      style: 'nextjs-portal { display: none !important; }',
    });
    await toggle.click();
    await expect(page.locator('.lms-shell')).toHaveAttribute(
      'data-lms-theme',
      'light',
    );
    await axe();
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-c/session-player-light.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#f2f7fc',
      style: 'nextjs-portal { display: none !important; }',
    });
    if (course.sections.length > 1) {
      await page.getByRole('link', { name: 'Next Session' }).click();
      await expect(
        page.getByText(`Session 2 of ${course.sections.length}`),
      ).toBeVisible();
      await page.getByRole('link', { name: 'Previous Session' }).click();
      await expect(
        page.getByText(`Session 1 of ${course.sections.length}`),
      ).toBeVisible();
    }

    await page.setViewportSize({ width: 820, height: 1000 });
    await page.goto(`/learn/courses/${course.id}/sessions/${section.id}`);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await axe();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/learn/courses/${course.id}/sessions/${section.id}`);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole('heading', { name: section.title }),
    ).toBeVisible();
    await axe();
    await page.screenshot({
      path: 'docs/screenshots/admin2/checkpoint-c/session-player-mobile.png',
      fullPage: true,
      mask: screenshotMasks,
      maskColor: '#f2f7fc',
      style: 'nextjs-portal { display: none !important; }',
    });
    const deniedResponse = await page.goto(
      `/learn/courses/not-enrolled-${course.id}/sessions/${section.id}`,
    );
    expect(deniedResponse?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { name: 'Course not available' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: section.title }),
    ).toHaveCount(0);

    const firstLesson = course.sections.flatMap((item) => item.items)[0];
    if (firstLesson) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`/learn/courses/${course.id}/lessons/${firstLesson.id}`);
      await expect(
        page.getByRole('button', { name: 'Course Outline' }),
      ).toBeHidden();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/learn/courses/${course.id}/lessons/${firstLesson.id}`);
      await expect(
        page.getByRole('button', { name: 'Course Outline' }),
      ).toBeVisible();
      await axe();
    }

    await page.setViewportSize({ width: 820, height: 1000 });
    for (const path of ['/learn', `/learn/courses/${course.id}`]) {
      await page.goto(path);
      // Home/course render separate mobile and desktop compositions; inspect the
      // visible heading instead of the first (possibly hidden) responsive copy.
      await expect(
        page.locator('.lms-content h1:visible').first(),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await axe();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/learn');
    await expect(page.locator('.lms-b-mobile-legacy')).toBeVisible();
    await expect(page.locator('.lms-b-desktop-tablet')).toBeHidden();
    await expect(
      page.getByRole('heading', { name: 'Continue Learning' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const mobileNavigation = page.getByRole('dialog', {
      name: 'Student navigation',
    });
    await expect(mobileNavigation).toBeVisible();
    await expect(mobileNavigation.getByRole('link')).toHaveCount(9);
    await page.keyboard.press('Escape');
    await expect(mobileNavigation).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto(`/learn/courses/${course.id}`);
    await expect(page.locator('.lms-b-course')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: course.title, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
    await expect(page.locator('.lms-b-session').first()).toBeVisible();
    await expect(
      page.locator('.lms-b-session').first().getByRole('link', {
        name: 'Open session',
      }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    if (sessionId)
      await clerk.sessions.revokeSession(sessionId).catch(() => {});
    if (tokenId)
      await clerk.signInTokens.revokeSignInToken(tokenId).catch(() => {});
    await db.$disconnect();
  }
});
