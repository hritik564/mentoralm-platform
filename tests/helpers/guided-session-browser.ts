import type { Page } from '@playwright/test';
import { AcademicAuthoring } from '../../src/lib/admin/academic/authoring';
import { GuidedSessions } from '../../src/lib/admin/guided-sessions';
import { LiveClasses } from '../../src/lib/lms/live-classes';
import { adminId, adminHandle } from '../../src/lib/admin/handles';
import { adminPermissions } from '../../src/lib/admin/permissions';
import type { guidedFixture } from './guided-session-fixture';
export async function guidedBrowser(
  page: Page,
  f: Awaited<ReturnType<typeof guidedFixture>>,
  bundle: string,
  css: string,
  options: { student?: boolean; academicOnly?: boolean } = {},
) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const now = () => new Date('2030-01-01T10:20Z');
  const directory = {
    search: async () => [],
    lookup: async (ids: string[]) =>
      new Map(
        ids.map((id) => [
          id,
          {
            name: 'Instructor Example',
            email: 'example@example.test',
            phone: null,
            status: 'Active' as const,
          },
        ]),
      ),
  };
  const actor = options.academicOnly ? f.staff : f.admin;
  if (options.academicOnly)
    await f.db.adminAuthorization.update({
      where: { userId: actor.id },
      data: { permissions: ['ACADEMICS_MANAGE'] },
    });
  const r = new AcademicAuthoring(f.db, actor.id),
    g = new GuidedSessions(
      f.db,
      actor.id,
      () => new Date('2030-01-01T09:00Z'),
      directory,
    ),
    student = new LiveClasses(f.db, f.student.id, now, directory);
  await page.clock.setFixedTime(now());
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1:3191') {
      // Never contact the real provider: this is a navigation assertion only.
      if (
        options.student &&
        url.hostname === 'webinar.gg' &&
        req.isNavigationRequest()
      ) {
        await route.fulfill({
          contentType: 'text/html',
          body: '<title>Test handoff</title>Authorized meeting navigation intercepted; no provider request sent.',
        });
        return;
      }
      errors.push('Unexpected external request');
      await route.abort();
      return;
    }
    if (url.pathname === '/fixture-bundle.js') {
      await route.fulfill({ contentType: 'text/javascript', body: bundle });
      return;
    }
    if (url.pathname === '/fixture.css') {
      await route.fulfill({ contentType: 'text/css', body: css });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        const p = url.pathname.split('/').slice(3),
          body = req.method() === 'POST' ? req.postDataJSON() : undefined;
        let result: unknown;
        if (url.pathname.startsWith('/api/lms/live-classes/'))
          result = await student.join(url.pathname.split('/').at(-1)!);
        else if (p[0] === 'session-builder') {
          const c = adminId('course', p[1]),
            s = adminId('section', p[2]);
          if (!body) result = await g.view(c, s);
          else if (p[3] === 'schedule') {
            const { batchRef, instructorRef, itemRef, ...rest } = body;
            result = {
              ref: adminHandle(
                'session',
                await g.schedule(c, s, p[4] ? adminId('session', p[4]) : null, {
                  ...rest,
                  batchId: adminId('batch', batchRef),
                  instructorId: instructorRef
                    ? adminId('instructor', instructorRef)
                    : null,
                  itemId: itemRef ? adminId('item', itemRef) : null,
                }),
              ),
            };
          } else if (p[4] === 'access')
            result = {
              ref: adminHandle(
                'session',
                await g.access(c, s, adminId('session', p[3]), body),
              ),
            };
        } else if (p[0] === 'academic' && p[1] === 'courses') {
          const c = adminId('course', p[2]),
            s = p[4] ? adminId('section', p[4]) : null,
            i = p[6] ? adminId('item', p[6]) : null;
          if (!body) result = i ? await r.item(c, s!, i) : await r.builder(c);
          else if (p[3] === 'sections' && p[5] === 'items')
            result = {
              ref: adminHandle('item', await r.saveItem(c, s!, i, body)),
            };
          else if (p[3] === 'sections' && p[5] === 'order')
            result = {
              ref: adminHandle('section', await r.order(c, null, s!, body)),
            };
          else if (p[3] === 'sections')
            result = {
              ref: adminHandle('section', await r.saveSection(c, s, body)),
            };
        }
        if (result === undefined) throw Error('Unexpected fixture API');
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify(result),
        });
      } catch (e) {
        const code = (e as { code?: string }).code;
        await route.fulfill({
          status: code === 'FORBIDDEN' ? 403 : code === 'CONFLICT' ? 409 : 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error:
              code === 'CONFLICT'
                ? 'This schedule changed. Reload before saving.'
                : code === 'FORBIDDEN'
                  ? 'This action is not available.'
                  : 'Check publication prerequisites and field values.',
          }),
        });
      }
      return;
    }
    if (req.isNavigationRequest()) {
      const fixture = JSON.stringify({
        theme: 'light',
        access: {
          authority: 'SCOPED',
          permissions: options.academicOnly
            ? ['ACADEMICS_MANAGE']
            : adminPermissions,
        },
        liveClasses: options.student ? await student.list() : undefined,
      })
        .replaceAll('&', '&amp;')
        .replaceAll("'", '&#39;')
        .replaceAll('<', '&lt;');
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guided session test</title><link rel="stylesheet" href="/fixture.css"></head><body><div id="fixture-root" data-fixture='${fixture}'></div><script src="/fixture-bundle.js"></script></body></html>`,
      });
      return;
    }
    await route.fulfill({ status: 204, body: '' });
  });
  return errors;
}
