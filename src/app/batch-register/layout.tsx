import { cookies } from 'next/headers';
import { DashboardTheme } from '@/components/dashboard/theme/DashboardTheme';
import { productThemeCookie, resolveProductTheme } from '@/lib/dashboard/theme';
import '@/styles/lms.css';
import '@/styles/lms-reset.css';
import '@/styles/lms-theme.css';
import '@/styles/lms-account.css';

export default async function BatchRegistrationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = resolveProductTheme(
    (await cookies()).get(productThemeCookie)?.value,
    undefined,
    'dark',
  );

  return (
    <DashboardTheme initialTheme={theme}>
      <div className="lms-shell" data-lms-theme={theme}>
        {children}
      </div>
    </DashboardTheme>
  );
}
