import { test, expect } from '@playwright/test';

test('restricted staging readiness and anonymous authorization smoke', async ({
  page,
  baseURL,
}) => {
  const initial = await page.goto('/');
  expect(initial?.status()).toBe(200);
  const live = await page.request.get(
    new URL('/api/health', baseURL).toString(),
  );
  expect(live.status()).toBe(200);
  expect(live.headers()['cache-control']).toContain('no-store');
  expect(live.headers()['strict-transport-security']).toContain(
    'max-age=86400',
  );
  await expect(live.json()).resolves.toEqual({ status: 'ok' });

  const readiness = await page.request.get(
    new URL('/api/readiness', baseURL).toString(),
  );
  expect(readiness.status()).toBe(200);
  expect(readiness.headers()['cache-control']).toContain('no-store');
  await expect(readiness.json()).resolves.toEqual({ status: 'ready' });

  const adminApi = await page.request.get(
    new URL('/api/admin/overview', baseURL).toString(),
  );
  expect(adminApi.status()).toBe(401);

  const studentApi = await page.request.get(
    new URL('/api/lms/courses', baseURL).toString(),
  );
  expect(studentApi.status()).toBe(401);

  const adminPage = await page.goto('/admin');
  expect(adminPage?.status()).toBe(200);
  await expect(page).toHaveURL(/\/admin-auth\/sign-in/);
});
