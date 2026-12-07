import { test, expect } from '@playwright/test';
import { loadEnvConfig } from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { localSeedUrl, verifyDatabase } from '../scripts/lms-owner/safety';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';

loadEnvConfig(process.cwd(), true);

test('Existing Development Admin Dashboard light and dark visual review', async ({
  page,
  context,
}) => {
  const url = localSeedUrl(process.env);
  const owner = process.env.ADMIN_UI_OWNER;
  if (!owner)
    throw Error('ADMIN_UI_OWNER must identify the existing Development Admin.');

  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const users = owner.startsWith('user_')
    ? [await clerk.users.getUser(owner)]
    : (await clerk.users.getUserList({ emailAddress: [owner], limit: 2 })).data;
  expect(users).toHaveLength(1);

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }, { schema: 'public' }),
  });
  let sessionId: string | undefined;
  let tokenId: string | undefined;
  try {
    await verifyDatabase(db);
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

    await mkdir('docs/screenshots/admin2/premium-ui', { recursive: true });
    await context.addCookies([
      {
        name: 'mentoralm-product-theme',
        value: 'light',
        url: 'http://127.0.0.1:3001',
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

    await page.setViewportSize({ width: 390, height: 844 });
    await scan();
  } finally {
    if (sessionId)
      await clerk.sessions.revokeSession(sessionId).catch(() => {});
    if (tokenId)
      await clerk.signInTokens.revokeSignInToken(tokenId).catch(() => {});
    await db.$disconnect();
  }
});
