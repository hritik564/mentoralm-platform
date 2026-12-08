'use client';
import Image from 'next/image';
import Link from 'next/link';
import { lmsHref } from '@/lib/platform/domains';
import {
  DashboardThemeToggle,
  useDashboardTheme,
} from '../dashboard/theme/DashboardTheme';
export function LmsAuthFrame({ children }: { children: React.ReactNode }) {
  const { theme } = useDashboardTheme();
  return (
    <div className="lms-shell lms-auth-shell" data-lms-theme={theme}>
      <header className="lms-auth-header">
        <Link
          className="lms-auth-wordmark"
          href={lmsHref('/learn')}
          aria-label="MentoraLM home"
        >
          <Image
            className="lms-auth-logo lms-auth-logo--dark"
            src="/brand/mentoralm-logo-horizontal-full-transparent.png"
            alt=""
            aria-hidden="true"
            width={2178}
            height={722}
            priority
          />
          <Image
            className="lms-auth-logo lms-auth-logo--light"
            src="/brand/mentoralm-logo-horizontal-full-transparent-light.png"
            alt=""
            aria-hidden="true"
            width={2173}
            height={724}
            priority
          />
        </Link>
        <DashboardThemeToggle className="lms-theme-toggle" />
      </header>
      <main className="lms-auth-layout">
        <section className="lms-auth-story" aria-label="Mentora learning">
          <p className="lms-eyebrow">Your learning workspace</p>
          <h1>
            Ready to shape{' '}
            <span className="lms-auth-emphasis">
              your future?
              <svg viewBox="0 0 320 28" aria-hidden="true" focusable="false">
                <path d="M5 20C82 2 218 1 315 17" />
              </svg>
            </span>
          </h1>
          <p>Your learning journey starts with MentoraLM.</p>
        </section>
        <section className="lms-auth-panel" aria-label="Student account entry">
          {children}
        </section>
      </main>
      <footer className="lms-auth-footer">MentoraLM Student LMS</footer>
    </div>
  );
}
