'use client';
import { useState } from 'react';
import { useClerk } from '@clerk/nextjs';
import { lmsHref } from '@/lib/platform/domains';
import { ProductButton } from '@/components/ui/ProductButton';

export function MobileLmsSignOut() {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="lms-mobile-signout-action">
      <ProductButton
        variant="danger"
        disabled={busy}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await signOut({ redirectUrl: lmsHref('/learn') });
          } catch {
            setError('Unable to sign out. Please try again.');
            setBusy(false);
          }
        }}
      >
        Sign Out
      </ProductButton>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
