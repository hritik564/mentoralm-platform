import { getDatabase } from '@/lib/db/client';
import {
  logUnavailable,
  withRequestContext,
} from '@/lib/production/request-context';
import { PrismaWelcomeEmailRepository } from '@/lib/welcome-email/repository';
import { verifyClerkWebhookRequest } from '@/lib/welcome-email/webhook';
import {
  acceptWelcomeClerkEvent,
  runWelcomeEmailWorker,
} from '@/lib/welcome-email/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return withRequestContext(request, async () => {
    let event: unknown;
    try {
      event = await verifyClerkWebhookRequest(request);
    } catch {
      if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET?.trim())
        return Response.json(
          { error: 'Webhook verification is not configured.' },
          { status: 503, headers: { 'Cache-Control': 'no-store' } },
        );
      return Response.json(
        { error: 'Webhook signature is invalid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    try {
      const repository = new PrismaWelcomeEmailRepository(getDatabase());
      const accepted = await acceptWelcomeClerkEvent(
        event,
        repository,
        process.env.WELCOME_EMAILS_ENABLED_AFTER,
      );
      if (accepted === 'queued' || accepted === 'woken')
        await runWelcomeEmailWorker({ repository, limit: 1 });
      return new Response(null, {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      });
    } catch {
      logUnavailable('WELCOME_WEBHOOK_UNAVAILABLE');
      return Response.json(
        { error: 'Welcome email processing is temporarily unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  });
}
