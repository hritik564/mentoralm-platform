import assert from 'node:assert/strict';
import test from 'node:test';
import { publicAuthDestination } from '../src/lib/auth/redirects';
import {
  forwardedLmsRouteHeaders,
  lmsResolvedRouteHeader,
} from '../src/lib/auth/lms-entry';
import { lmsHref } from '../src/lib/platform/domains';
import { canEnterStudentLmsHome } from '../src/lib/lms/home-access';

test('public sign-in and sign-up default to LMS Home but preserve explicit continuations', () => {
  assert.equal(publicAuthDestination(undefined), lmsHref('/learn'));
  assert.equal(publicAuthDestination('not-a-route'), lmsHref('/learn'));
  assert.equal(
    publicAuthDestination('https://attacker.example'),
    lmsHref('/learn'),
  );
  assert.equal(publicAuthDestination('/dashboard'), '/dashboard');
  assert.equal(
    publicAuthDestination('/learn/courses/courseA'),
    lmsHref('/learn/courses/courseA'),
  );
});

test('only the authenticated Student Home may open before LMS entitlement', () => {
  assert.equal(
    canEnterStudentLmsHome({ role: 'STUDENT', lmsAccessOverride: null }),
    true,
  );
  assert.equal(
    canEnterStudentLmsHome({ role: 'STUDENT', lmsAccessOverride: 'ENABLED' }),
    true,
  );
  assert.equal(
    canEnterStudentLmsHome({ role: 'STUDENT', lmsAccessOverride: 'DISABLED' }),
    false,
  );
  assert.equal(
    canEnterStudentLmsHome({ role: 'ADMIN', lmsAccessOverride: null }),
    false,
  );
  assert.equal(
    canEnterStudentLmsHome({ role: 'INSTRUCTOR', lmsAccessOverride: null }),
    false,
  );
});

test('the proxy overwrites spoofed route headers and never forwards non-LMS paths as LMS routes', () => {
  const requestHeaders = new Headers([[lmsResolvedRouteHeader, '/learn']]);
  const forwarded = forwardedLmsRouteHeaders(
    requestHeaders,
    '/learn/courses/courseA/sessions/sessionA',
  );
  assert.equal(
    forwarded.get(lmsResolvedRouteHeader),
    '/learn/courses/courseA/sessions/sessionA',
  );
  assert.equal(requestHeaders.get(lmsResolvedRouteHeader), '/learn');
  assert.equal(
    forwardedLmsRouteHeaders(requestHeaders, '/admin').has(
      lmsResolvedRouteHeader,
    ),
    false,
  );
});
