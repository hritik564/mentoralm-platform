import { verifyWebhook } from '@clerk/backend/webhooks';

export async function verifyClerkWebhookRequest(
  request: Request,
  signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET,
) {
  if (!signingSecret?.trim())
    throw new Error('CLERK_WEBHOOK_SIGNING_SECRET_MISSING');
  return verifyWebhook(request, { signingSecret });
}
