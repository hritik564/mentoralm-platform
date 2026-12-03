import { schoolHeaders } from '@/lib/school-registration/headers';
export const dynamic = 'force-dynamic';
/** Deliberately bypasses React/Clerk/analytics: no third-party script can inspect the fragment. */
export async function GET() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>MentoraLM school invitation</title><script src="/school-invite/bootstrap" defer></script></head><body><main><h1>MentoraLM school registration</h1><p id="status" role="status">Opening your invitation securely…</p><noscript>JavaScript is required to open this invitation securely.</noscript><a href="mailto:care@mentoralm.com">Contact Support</a></main></body></html>',
    {
      headers: {
        ...schoolHeaders,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  );
}
