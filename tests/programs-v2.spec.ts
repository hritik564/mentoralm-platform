import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { programsFixture, courseData } from './helpers/programs-v2';
import { AcademicAuthoring } from '../src/lib/admin/academic/authoring';
import { adminId, adminHandle } from '../src/lib/admin/handles';
import { accessFor } from './helpers/admin-ui/data';

const output = resolve('docs/reviews/programs-v2-sprint01');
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
      ].map((n) => readFile(`src/styles/${n}.css`, 'utf8')),
    )
  ).join('\n');
});
async function setup(
  page: Page,
  f: Awaited<ReturnType<typeof programsFixture>>,
  denied = false,
) {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const r = new AcademicAuthoring(f.db, denied ? f.staff.id : f.admin.id);
  await page.route('**/*', async (route) => {
    const request = route.request(),
      u = new URL(request.url());
    if (u.origin !== 'http://127.0.0.1:3191') {
      errors.push('Unexpected external request');
      await route.abort();
      return;
    }
    if (u.pathname === '/fixture-bundle.js') {
      await route.fulfill({ contentType: 'text/javascript', body: bundle });
      return;
    }
    if (u.pathname === '/fixture.css') {
      await route.fulfill({ contentType: 'text/css', body: css });
      return;
    }
    if (u.pathname.startsWith('/api/admin/')) {
      requests.push(`${request.method()} ${u.pathname}${u.search}`);
      try {
        const path = u.pathname.slice('/api/admin/'.length).split('/');
        const q = Object.fromEntries(u.searchParams);
        const input =
          request.method() === 'POST' ? request.postDataJSON() : undefined;
        let value: unknown;
        if (path[0] === 'academic') {
          if (path[1] === 'programs')
            value = input
              ? {
                  ref: adminHandle(
                    'program',
                    await r.saveProgram(
                      path[2] ? adminId('program', path[2]) : null,
                      input,
                    ),
                  ),
                }
              : await r.programs(q);
          else if (path[1] === 'courses') {
            if (input && path[3] === 'sections') {
              value =
                path[5] === 'items'
                  ? {
                      ref: adminHandle(
                        'item',
                        await r.saveItem(
                          adminId('course', path[2]),
                          adminId('section', path[4]),
                          null,
                          input,
                        ),
                      ),
                    }
                  : {
                      ref: adminHandle(
                        'section',
                        await r.saveSection(
                          adminId('course', path[2]),
                          path[4] ? adminId('section', path[4]) : null,
                          input,
                        ),
                      ),
                    };
            } else if (input) {
              const data = {
                ...input,
                programId: input.programId
                  ? adminId('program', input.programId)
                  : null,
              };
              value = {
                ref: adminHandle(
                  'course',
                  await r.saveCourse(
                    path[2] ? adminId('course', path[2]) : null,
                    data,
                  ),
                ),
              };
            } else
              value = path[2]
                ? await r.builder(adminId('course', path[2]))
                : await r.courses({
                    ...q,
                    program: q.program
                      ? adminId('program', q.program)
                      : undefined,
                  });
          }
        } else if (path.join('/') === 'choices/programs') {
          await r.authorize();
          value = (await f.db.program.findMany({ take: 50 })).map((p) => ({
            ref: adminHandle('program', p.id),
            label: p.title,
          }));
        }
        if (value === undefined) throw Error('Unexpected fixture API');
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify(value),
        });
      } catch (e) {
        const code = (e as { code?: string }).code;
        await route.fulfill({
          status: code === 'FORBIDDEN' ? 403 : 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: code || 'Fixture request failed' }),
        });
      }
      return;
    }
    if (request.isNavigationRequest()) {
      const fixture = JSON.stringify({
        theme: 'light',
        access: accessFor(denied ? 'marketplace' : 'academics'),
      });
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Programs test</title><link rel="stylesheet" href="/fixture.css"></head><body><div id="fixture-root" data-fixture='${fixture}'></div><script src="/fixture-bundle.js"></script></body></html>`,
      });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });
  return { requests, errors };
}
for (const width of [1440, 390])
  test(`Program creation to Course curriculum and editing at ${width}px`, async ({
    page,
  }) => {
    const f = await programsFixture();
    try {
      const state = await setup(page, f);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/admin/programs');
      await page
        .getByRole('button', { name: 'Create Program', exact: true })
        .click();
      await page.getByLabel('Title', { exact: true }).fill('AI for YoungMinds');
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'AI for YoungMinds', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Add Course', exact: true })
        .click();
      await expect(page.getByRole('dialog')).toContainText('AI for YoungMinds');
      await expect(page.getByLabel('Program', { exact: true })).toHaveCount(0);
      await page.getByLabel('Course title').fill('AI for YoungMinds – Basic');
      await page
        .getByLabel('Description', { exact: true })
        .fill('An introduction to AI');
      await page.getByLabel('Thumbnail alternative text').fill('Campus');
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        page.getByRole('heading', {
          name: 'AI for YoungMinds – Basic',
          exact: true,
        }),
      ).toBeVisible();
      await expect(page.locator('.academic-eyebrow').first()).toContainText(
        'AI for YoungMinds',
      );
      await expect(
        page.getByRole('heading', {
          name: /Next: Add your first curriculum session/,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Course metadata', exact: true })
        .click();
      await page.getByLabel('Course title').fill('AI Basic Updated');
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'AI Basic Updated', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Add session', exact: true })
        .click();
      await page
        .getByRole('dialog')
        .getByLabel('Title', { exact: true })
        .fill('Introduction session');
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        page.getByRole('heading', {
          name: 'Introduction session',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('region', { name: 'Curriculum guidance' }),
      ).toContainText('1 curriculum sessions · 0 published · 1 drafts');
      await page
        .getByRole('button', { name: 'Add content', exact: true })
        .click();
      await page
        .getByRole('dialog')
        .getByLabel('Title', { exact: true })
        .fill('Introductory live class');
      await page
        .getByLabel('Learning item type', { exact: true })
        .selectOption('LIVE_SESSION');
      await page
        .getByRole('button', { name: 'Save changes', exact: true })
        .click();
      await expect(
        page.getByRole('button', {
          name: 'Introductory live class',
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Publish Course', exact: true })
        .click();
      await expect(
        page.getByText('INVALID_INPUT', { exact: true }),
      ).toBeVisible();
      expect((await f.db.course.findFirstOrThrow()).published).toBe(false);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${output}/${width}-course.png`,
        fullPage: true,
      });
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.getByRole('link', { name: '← Programs', exact: true }).click();
      await page
        .getByRole('button', {
          name: 'AI for YoungMinds 1 Course',
          exact: true,
        })
        .click();
      await expect(
        page.getByRole('heading', { name: 'AI Basic Updated', exact: true }),
      ).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${output}/${width}-programs.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
      const course = await f.db.course.findFirstOrThrow();
      const program = await f.db.program.findFirstOrThrow();
      expect(course.programId).toBe(program.id);
      expect(course.published).toBe(false);
      expect(await f.db.enrollment.count()).toBe(0);
      expect(await f.db.marketplaceEntitlement.count()).toBe(0);
      expect(await f.db.marketplaceDelivery.count()).toBe(0);
      expect(state.errors).toEqual([]);
    } finally {
      await f.cleanup();
    }
  });
test('Marketplace-only staff cannot author Programs; direct academic reads and writes remain denied', async ({
  page,
}) => {
  const f = await programsFixture();
  try {
    const state = await setup(page, f, true);
    await page.goto('/admin/programs');
    await expect(
      page.getByRole('heading', { name: 'Access unavailable', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Create Program', exact: true }),
    ).toHaveCount(0);
    expect(state.requests).toEqual([]);
    expect(
      await page.evaluate(
        async () => (await fetch('/api/admin/academic/programs')).status,
      ),
    ).toBe(403);
    expect(
      await page.evaluate(
        async () =>
          (
            await fetch('/api/admin/academic/programs', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ title: 'Denied' }),
            })
          ).status,
      ),
    ).toBe(403);
    expect(await f.db.program.count()).toBe(0);
  } finally {
    await f.cleanup();
  }
});

test('Program and Course pagination, search and legacy All Courses remain reachable', async ({
  page,
}) => {
  const f = await programsFixture();
  try {
    const r = f.authoring;
    for (let i = 0; i < 21; i++)
      await r.saveProgram(null, { title: `Paged Program ${i}` });
    const second = (await r.programs({ page: '2' })).rows[0];
    for (let i = 0; i < 21; i++)
      await r.saveCourse(null, {
        ...courseData,
        title: `Paged Course ${i}`,
        programId: adminId('program', second.ref),
      });
    const course = (
      await r.courses({ program: adminId('program', second.ref), page: '2' })
    ).rows[0];
    await setup(page, f);
    await page.goto('/admin/programs');
    const directory = page.getByRole('region', {
      name: 'Program directory',
      exact: true,
    });
    await directory.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      directory.getByText('Page 2 of 2', { exact: true }),
    ).toBeVisible();
    await directory
      .getByRole('button', { name: `${second.title} 21 Courses`, exact: true })
      .click();
    const selected = page.getByRole('region', {
      name: 'Selected Program',
      exact: true,
    });
    await selected.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      selected.getByRole('heading', { name: course.title, exact: true }),
    ).toBeVisible();
    await page
      .getByLabel('Search Programs', { exact: true })
      .fill(second.title);
    await directory
      .getByRole('button', { name: 'Search', exact: true })
      .click();
    await expect(
      directory.getByText('Page 1 of 1', { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'All Courses', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'All Courses', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', {
        name: 'Open guided Programs workspace →',
        exact: true,
      }),
    ).toHaveAttribute('href', '/admin/programs');
  } finally {
    await f.cleanup();
  }
});
