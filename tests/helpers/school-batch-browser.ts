import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { AcademicAuthoring } from '../../src/lib/admin/academic/authoring';
import { GuidedSessions } from '../../src/lib/admin/guided-sessions';
import { SchoolRegistration } from '../../src/lib/school-registration/student';
import { RegistrationAdmin } from '../../src/lib/school-registration/admin';
import { GuidedBatches } from '../../src/lib/admin/guided-batches';
import { adminId, adminHandle } from '../../src/lib/admin/handles';
import { adminPermissions } from '../../src/lib/admin/permissions';
import type { schoolFixture } from './school-batches';
export async function schoolBrowser(
  page: Page,
  f: Awaited<ReturnType<typeof schoolFixture>>,
  bundle: string,
  css: string,
  options: {
    academicOnly?: boolean;
    registration?: { browser: string; userId?: string };
  } = {},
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
    batches = new GuidedBatches(f.db, actor.id, f.directory),
    registration = new RegistrationAdmin(f.db, actor.id, now);
  await page.clock.setFixedTime(now());
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1:3191') {
      errors.push('Unexpected external request');
      await route.abort();
      return;
    }
    if (url.pathname === '/brand/mentoralm-logo.jpeg') {
      await route.fulfill({
        contentType: 'image/jpeg',
        body: await readFile('public/brand/mentoralm-logo.jpeg'),
      });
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
        if (
          url.pathname.startsWith('/api/school-registration/') &&
          options.registration
        ) {
          const student = new SchoolRegistration(f.db, now),
            action = url.pathname.split('/').at(-1);
          if (req.method() === 'POST' && action === 'claim') {
            await student.claim(
              options.registration.browser,
              options.registration.userId!,
            );
            result = await student.read(
              options.registration.browser,
              options.registration.userId,
            );
          } else if (body) {
            result = await student.submit(
              options.registration.browser,
              options.registration.userId!,
              body,
            );
          } else
            result = await student.read(
              options.registration.browser,
              options.registration.userId,
            );
        } else if (p[0] === 'school-registration') {
          const c = adminId('course', p[1]),
            b = adminId('batch', p[2]),
            q = Object.fromEntries(url.searchParams);
          if (!body)
            result =
              p[3] === 'applications'
                ? await registration.applications(c, b, q)
                : await registration.view(c, b, q);
          else if (p[3] === 'invitations' && !p[4]) {
            const { sponsorshipRef, ...rest } = body;
            const i = await registration.issue(c, b, {
              ...rest,
              sponsorshipId: sponsorshipRef
                ? adminId('school-sponsor', sponsorshipRef)
                : null,
            });
            result = {
              ref: i.ref,
              url: `http://127.0.0.1:3191/school-invite#invite=${i.token}`,
            };
          } else if (p[3] === 'invitations' || p[3] === 'close') {
            await registration.revoke(
              c,
              b,
              p[4] ? adminId('school-invitation', p[4]) : null,
            );
            result = { saved: true };
          } else if (p[3] === 'sponsors' && !p[4])
            result = { ref: await registration.sponsor(c, b, body) };
          else if (p[3] === 'sponsors') {
            await registration.revokeSponsor(
              c,
              b,
              adminId('school-sponsor', p[4]),
              body,
            );
            result = { saved: true };
          } else if (p[3] === 'applications') {
            const { sponsorshipRef, ...rest } = body;
            await registration.review(
              c,
              b,
              adminId('school-application', p[4]),
              sponsorshipRef
                ? {
                    ...rest,
                    sponsorshipId: adminId('school-sponsor', sponsorshipRef),
                  }
                : rest,
            );
            result = { saved: true };
          }
        } else if (p[0] === 'school-batches') {
          const c = adminId('course', p[1]),
            b = p[2] && p[2] !== 'instructors' ? adminId('batch', p[2]) : null,
            q = Object.fromEntries(url.searchParams);
          if (!body) {
            if (!p[2]) result = await batches.list(c, q);
            else if (p[2] === 'instructors')
              result = await batches.instructors(c, q);
            else if (p[3] === 'students')
              result = await batches.students(c, b!, q);
            else result = await batches.view(c, b!, q);
          } else if (p[3] === 'instructors') {
            const { instructorRef, ...rest } = body;
            result = {
              ref: adminHandle(
                'batch',
                await batches.assign(c, b!, {
                  ...rest,
                  instructorId: adminId('instructor', instructorRef),
                }),
              ),
            };
          } else {
            const { instructorRefs, ...rest } = body;
            result = {
              ref: adminHandle(
                'batch',
                await batches.save(c, b, {
                  ...rest,
                  instructorIds: instructorRefs.map((ref: string) =>
                    adminId('instructor', ref),
                  ),
                }),
              ),
            };
          }
        } else if (p[0] === 'session-builder') {
          const c = adminId('course', p[1]),
            s = adminId('section', p[2]);
          if (!body)
            result = await g.view(
              c,
              s,
              url.searchParams.get('batch')
                ? adminId('batch', url.searchParams.get('batch')!)
                : undefined,
              url.searchParams.has('occurrence')
                ? adminId('session', url.searchParams.get('occurrence')!)
                : undefined,
            );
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
        schoolRegistration: options.registration
          ? await new SchoolRegistration(f.db, now).read(
              options.registration.browser,
              options.registration.userId,
            )
          : undefined,
        theme: 'light',
        access: {
          authority: 'SCOPED',
          permissions: options.academicOnly
            ? ['ACADEMICS_MANAGE']
            : adminPermissions,
        },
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
