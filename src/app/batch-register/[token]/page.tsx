import type { Metadata } from 'next';
import { BatchRegistrationClaim } from './BatchRegistrationClaim';

export const metadata: Metadata = {
  title: 'Join a MentoraLM Batch',
  robots: { index: false, follow: false },
};

export default async function BatchRegistrationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="batch-registration-page">
      <BatchRegistrationClaim token={token} />
    </main>
  );
}
