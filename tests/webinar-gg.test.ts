import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWebinarJoinUrl,
  verifyWebinarMapping,
} from '../src/lib/lms/webinar-gg';

test('Webinar.gg join token stays server-side and is attached only to the authorized destination', async () => {
  const before = process.env.WEBINAR_GG_TOKEN;
  process.env.WEBINAR_GG_TOKEN = ['synthetic', 'provider', 'credential'].join(
    '_',
  );
  let captured: RequestInit | undefined;
  try {
    const url = await createWebinarJoinUrl({
      webinarId: 'synthetic-provider-webinar',
      baseUrl: 'https://webinar.gg/join/synthetic-room',
      identity: {
        firstName: 'Synthetic',
        lastName: 'Student',
        email: 'student-a@example.test',
      },
      now: new Date('2030-01-01T10:20:00Z'),
      fetchImpl: async (_input, init) => {
        captured = init;
        return Response.json(
          {
            success: true,
            data: {
              token: 'synthetic-one-time-token',
              expiresAt: '2030-01-01T10:25:00Z',
            },
          },
          { status: 200 },
        );
      },
    });
    assert.equal(
      url,
      'https://webinar.gg/join/synthetic-room?token=synthetic-one-time-token',
    );
    assert.equal(
      (captured?.headers as Record<string, string>).Authorization,
      `Bearer ${process.env.WEBINAR_GG_TOKEN}`,
    );
    assert.equal(captured?.cache, 'no-store');
    assert.equal(
      JSON.parse(String(captured?.body)).email,
      'student-a@example.test',
    );
  } finally {
    if (before === undefined) delete process.env.WEBINAR_GG_TOKEN;
    else process.env.WEBINAR_GG_TOKEN = before;
  }
});

test('Webinar.gg adapter fails closed on expired/malformed tokens and provider errors', async () => {
  const before = process.env.WEBINAR_GG_TOKEN;
  process.env.WEBINAR_GG_TOKEN = ['synthetic', 'provider', 'credential'].join(
    '_',
  );
  const base = {
    webinarId: 'synthetic-provider-webinar',
    baseUrl: 'https://webinar.gg/join/synthetic-room',
    identity: {
      firstName: 'Synthetic',
      lastName: 'Student',
      email: 'student-a@example.test',
    },
    now: new Date('2030-01-01T10:20:00Z'),
  };
  try {
    await assert.rejects(
      createWebinarJoinUrl({
        ...base,
        fetchImpl: async () =>
          Response.json(
            {
              data: {
                token: 'expired-token',
                expiresAt: '2030-01-01T10:00:00Z',
              },
            },
            { status: 200 },
          ),
      }),
      { code: 'UNAVAILABLE' },
    );
    await assert.rejects(
      createWebinarJoinUrl({
        ...base,
        fetchImpl: async () =>
          Response.json(
            { data: { token: 'malformed token' } },
            { status: 200 },
          ),
      }),
      { code: 'UNAVAILABLE' },
    );
    await assert.rejects(
      createWebinarJoinUrl({
        ...base,
        fetchImpl: async () => Response.json({}, { status: 503 }),
      }),
      { code: 'UNAVAILABLE' },
    );
  } finally {
    if (before === undefined) delete process.env.WEBINAR_GG_TOKEN;
    else process.env.WEBINAR_GG_TOKEN = before;
  }
});

test('provider webinar mapping requires an account-owned matching ID and base URL', async () => {
  const before = process.env.WEBINAR_GG_TOKEN;
  process.env.WEBINAR_GG_TOKEN = ['synthetic', 'provider', 'credential'].join(
    '_',
  );
  const mapping = {
    webinarId: 'synthetic-provider-webinar',
    baseUrl: 'https://webinar.gg/join/synthetic-room',
  };
  try {
    await verifyWebinarMapping({
      ...mapping,
      fetchImpl: async () =>
        Response.json({
          success: true,
          data: {
            webinars: [
              {
                id: mapping.webinarId,
                url: mapping.baseUrl,
              },
            ],
          },
        }),
    });
    await assert.rejects(
      verifyWebinarMapping({
        ...mapping,
        fetchImpl: async () =>
          Response.json({
            success: true,
            data: {
              webinars: [
                {
                  id: mapping.webinarId,
                  url: 'https://webinar.gg/join/other-room',
                },
              ],
            },
          }),
      }),
      { code: 'INVALID_INPUT' },
    );
  } finally {
    if (before === undefined) delete process.env.WEBINAR_GG_TOKEN;
    else process.env.WEBINAR_GG_TOKEN = before;
  }
});
