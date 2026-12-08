import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { publicProgramCategories } from '../src/content/public-program-categories';
import { getSiteOrigin } from '../src/lib/site';

test('six public program discovery categories and strict origin configuration', () => {
  expect(publicProgramCategories).toHaveLength(6);
  expect(
    new Set(publicProgramCategories.map((category) => category.slug)).size,
  ).toBe(6);
  expect(getSiteOrigin('')).toBeUndefined();
  expect(getSiteOrigin('https://mentoralm.example')?.origin).toBe(
    'https://mentoralm.example',
  );
  for (const value of [
    'javascript:alert(1)',
    'https://user:password@mentoralm.example',
    'https://mentoralm.example/private',
    'https://mentoralm.example?query=1',
    'not a URL',
  ])
    expect(() => getSiteOrigin(value)).toThrow();
});

test('homepage is rendered with public SEO content before JavaScript', async ({
  request,
}) => {
  const response = await request.get('/');
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  expect(html).toContain('<h1');
  expect(html).toContain('Your Future');
  expect(html).toContain('name="description"');
  expect(html).toContain('property="og:title"');
  expect(html).not.toContain('application/ld+json');
  for (const id of ['programs', 'about', 'categories', 'lms', 'stories'])
    expect(html).toContain(`id="${id}"`);
  expect(html).not.toContain('id="journey"');
  expect(html).not.toContain('id="opportunities"');
  expect(html).not.toContain('id="resources"');
});

test('homepage has no runtime errors, overflow, missing image, or dead anchor', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Your Future, Powered by MentoraLM',
  );
  await expect(page.locator('main > section')).toHaveCount(6);
  await expect(page.locator('.home-category-card')).toHaveCount(6);
  await expect(page.locator('.home-story-placeholder')).toHaveCount(5);
  await expect(page.locator('.home-stories__note')).toContainText(
    'placeholders, not testimonials',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  for (const section of await page.locator('main > section').all()) {
    await section.scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
  }
  const broken = await page
    .locator('a[href^="#"]')
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute('href')!)
        .filter(
          (href) => !document.getElementById(decodeURIComponent(href.slice(1))),
        ),
    );
  expect(broken).toEqual([]);
  for (const image of await page.locator('img').all()) {
    if (!(await image.isVisible())) continue;
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty('complete', true);
  }
  const unloaded = await page
    .locator('img')
    .evaluateAll((images) =>
      images
        .filter(
          (image) =>
            image.getClientRects().length > 0 &&
            (image as HTMLImageElement).naturalWidth === 0,
        )
        .map((image) => image.getAttribute('src')),
    );
  expect(unloaded).toEqual([]);
  const unexpectedErrors = errors.filter(
    (error) =>
      !error.includes('"event":"dependency_unavailable"') ||
      !error.includes('"code":"MARKETPLACE_CATALOGUE_UNAVAILABLE"'),
  );
  const unavailableHeading = page.getByRole('heading', {
    name: 'Courses are temporarily unavailable',
  });
  await expect(unavailableHeading).toBeVisible();
  await expect(unavailableHeading).toHaveCSS('color', 'rgb(245, 245, 252)');
  expect(unexpectedErrors).toEqual([]);
});

test('whole homepage fits mobile through desktop and captures real review screenshots', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('main > section')).toHaveCount(6);
    for (const section of await page.locator('main > section').all()) {
      await section.scrollIntoViewIfNeeded();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `No horizontal page overflow at ${width}px`,
      ).toBe(true);
      expect(
        await section.evaluate(
          (element) => element.scrollWidth <= element.clientWidth + 1,
        ),
        `No section overflow at ${width}px`,
      ).toBe(true);
    }
    if ([375, 390, 1440].includes(width)) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: testInfo.outputPath(`homepage-${width}.png`),
        fullPage: true,
      });
    }
  }
});

test('responsive navigation works with keyboard, escape, and anchor selection', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  const trigger = page.getByRole('button', { name: 'Open navigation' });
  if ((page.viewportSize()?.width ?? 0) < 960) {
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('button', { name: 'Close navigation' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(
      page
        .getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: '01 Courses' }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(
      page.getByRole('navigation', { name: 'Mobile navigation' }),
    ).toBeHidden();
    await trigger.click();
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: '02 About' })
      .click();
    await expect(page).toHaveURL(/#about$/);
    await expect(
      page.getByRole('navigation', { name: 'Mobile navigation' }),
    ).toBeHidden();
  } else {
    await expect(trigger).toBeHidden();
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('button', { name: 'Courses', exact: true })
      .click();
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Explore All Courses', exact: true })
      .click();
    await expect(page).toHaveURL(/\/courses$/);
  }
});

test('homepage stories remain clearly non-testimonial until owner approval', async ({
  page,
}) => {
  await page.goto('/');
  const stories = page.locator('#stories');
  await expect(
    stories.getByRole('heading', { name: 'Real voices matter.' }),
  ).toBeVisible();
  await expect(stories.locator('.home-story-placeholder')).toHaveCount(5);
  await expect(stories).toContainText(
    'These cards are placeholders, not testimonials.',
  );
  await expect(stories).not.toContainText(
    /\b5 stars?\b|Top Rated|average rating/i,
  );
});

test('each interest category links to its own real catalogue filter', async ({
  page,
}) => {
  await page.goto('/');
  const origin = new URL(page.url()).origin;
  const cards = page.locator('.home-category-card');
  await expect(cards).toHaveCount(6);
  for (const category of publicProgramCategories) {
    await expect(
      page.getByRole('link', {
        name: `Browse ${category.title} programs`,
        exact: true,
      }),
    ).toHaveAttribute('href', `${origin}/courses?category=${category.slug}`);
  }
  await page.goto('/courses?category=artificial-intelligence');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Artificial Intelligence (AI) Programs',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Courses are temporarily unavailable' }),
  ).toBeVisible();
});

test('reduced motion keeps content visible and the homepage passes accessibility checks', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.reveal-pending')).toHaveCount(0);
  expect(
    await page
      .locator('.homepage-ambient-light')
      .evaluate((element) => getComputedStyle(element).animationName),
  ).toBe('none');
  await expect(
    page.getByRole('button', {
      name: 'Automatic slideshow disabled for reduced motion',
    }),
  ).toBeDisabled();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test('homepage remains readable without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.home-category-card')).toHaveCount(6);
  await expect(page.locator('.reveal-pending')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'View All Programs' }),
  ).toBeVisible();
  await context.close();
});

test('capture actual visual-review artifacts', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  for (const image of await page.locator('img').all()) {
    if (!(await image.isVisible())) continue;
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty('complete', true);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath('homepage.png'),
    fullPage: true,
  });
  await page.screenshot({ path: testInfo.outputPath('opening.png') });
});

test('footer has valid course, contact, LMS and policy destinations', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(
    footer.getByRole('link', { name: 'Courses & Programs' }),
  ).toHaveAttribute('href', /\/courses$/);
  await expect(
    footer.getByRole('link', { name: 'About MentoraLM' }),
  ).toHaveAttribute('href', '#about');
  await expect(
    footer.getByRole('link', { name: 'Contact MentoraLM' }),
  ).toHaveAttribute('href', 'mailto:care@mentoralm.com');
  await expect(
    footer.getByRole('link', { name: 'Student LMS' }),
  ).toHaveAttribute(
    'href',
    /^(?:https:\/\/students\.mentoralm\.com\/|\/learn)$/,
  );
  await expect(
    footer.getByRole('link', { name: 'Privacy Policy' }).first(),
  ).toHaveAttribute('href', '/privacy');
  await expect(
    footer.getByRole('link', { name: 'Terms & Conditions' }).first(),
  ).toHaveAttribute('href', '/terms');
});
