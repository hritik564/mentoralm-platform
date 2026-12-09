import 'server-only';
import { WELCOME_EMAIL_FROM, welcomeEmailIdempotencyKey } from './policy';

export interface WelcomeEmailPayload {
  recipientEmail: string;
  firstName: string;
  clerkUserId: string;
  templateId: string;
  apiKey: string;
}

export type WelcomeEmailSendResult =
  | { kind: 'sent'; resendEmailId: string }
  | { kind: 'retry'; errorCode: string }
  | { kind: 'review'; errorCode: string };

export async function sendWelcomeTemplate(
  payload: WelcomeEmailPayload,
  fetcher: typeof fetch = fetch,
): Promise<WelcomeEmailSendResult> {
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${payload.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': welcomeEmailIdempotencyKey(payload.clerkUserId),
      },
      body: JSON.stringify({
        from: WELCOME_EMAIL_FROM,
        to: [payload.recipientEmail],
        template: {
          id: payload.templateId,
          variables: { USER_FIRST_NAME: payload.firstName },
        },
      }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });

    if (!response.ok) {
      const errorCode = `RESEND_HTTP_${response.status}`;
      return response.status === 409 ||
        response.status === 429 ||
        response.status >= 500
        ? { kind: 'retry', errorCode }
        : { kind: 'review', errorCode };
    }
    const body: unknown = await response.json().catch(() => null);
    if (
      !body ||
      typeof body !== 'object' ||
      !('id' in body) ||
      typeof body.id !== 'string' ||
      !body.id
    )
      return { kind: 'retry', errorCode: 'RESEND_INVALID_RESPONSE' };
    return { kind: 'sent', resendEmailId: body.id };
  } catch {
    return { kind: 'retry', errorCode: 'RESEND_NETWORK' };
  }
}
