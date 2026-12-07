'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import {
  useDashboardTheme,
  DashboardThemeToggle,
} from '../dashboard/theme/DashboardTheme';
import type { AccountIdentity } from '../auth/UserAvatar';
import { LmsIcon } from './LmsPrimitives';
import { AccountMenu } from '../auth/AccountMenu';
import { DashboardDialog } from '../dashboard/DashboardDialog';
import { useClerk } from '@clerk/nextjs';
import { Brand } from '../layout/Brand';
import { lmsHref, websiteHref, lmsInternalPath } from '@/lib/platform/domains';

const learningLinks = [
  ['Dashboard', '/learn', 'home'],
  ['Learn', '/learn/lectures', 'learn'],
  ['Schedule', '/learn/schedule', 'calendar'],
  ['Assignments', '/learn/assignments', 'assignment'],
  ['Assessments', '/learn/assessments', 'quiz'],
  ['My Progress', '/learn/progress', 'attendance'],
] as const;
const accountLinks = [
  ['Help Center', '/learn/support', 'support'],
  ['Settings', '/learn/more', 'settings'],
] as const;
const preferenceKey = 'mentoralm-student-sidebar-collapsed';
const preferenceEvent = 'mentoralm-student-sidebar-preference';
function subscribePreference(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(preferenceEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(preferenceEvent, callback);
  };
}
function getPreference() {
  try {
    return localStorage.getItem(preferenceKey) === 'true';
  } catch {
    return false;
  }
}
function savePreference(value: boolean) {
  try {
    localStorage.setItem(preferenceKey, String(value));
    window.dispatchEvent(new Event(preferenceEvent));
  } catch {
    // Sidebar collapse is an optional preference.
  }
}

function SidebarNavigation({
  path,
  onNavigate,
  onSignOut,
}: {
  path: string;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const render = (label: string, href: string, icon: string) => {
    const cleanHref = href.split('#')[0];
    const active =
      path === cleanHref ||
      (cleanHref === '/learn/lectures' && path.startsWith('/learn/courses/')) ||
      (cleanHref === '/learn/assignments' && path.includes('/assignments/'));
    return (
      <Link
        key={label}
        href={lmsHref(href)}
        aria-current={active ? 'page' : undefined}
        aria-label={label}
        title={label}
        onClick={onNavigate}
      >
        <LmsIcon name={icon} />
        <span>{label}</span>
      </Link>
    );
  };
  return (
    <>
      <nav className="lms-side-nav" aria-label="Learning">
        <p className="lms-side-nav__label">Learning</p>
        {learningLinks.map(([label, href, icon]) => render(label, href, icon))}
      </nav>
      <nav className="lms-side-nav" aria-label="Support and account">
        <p className="lms-side-nav__label">Support &amp; Account</p>
        {accountLinks.map(([label, href, icon]) => render(label, href, icon))}
        {render('Profile', '/learn/profile', 'user')}
        <button
          type="button"
          aria-label="Sign Out"
          onClick={() => {
            onNavigate?.();
            onSignOut();
          }}
        >
          <LmsIcon name="logout" />
          <span>Sign Out</span>
        </button>
      </nav>
    </>
  );
}

export function LmsShell({
  user,
  children,
}: {
  user: AccountIdentity;
  children: React.ReactNode;
}) {
  const { signOut } = useClerk();
  const { theme } = useDashboardTheme();
  const rawPath = usePathname();
  const path = lmsInternalPath(rawPath) || rawPath;
  const collapsed = useSyncExternalStore(
    subscribePreference,
    getPreference,
    () => false,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const focusedPlayer =
    path.includes('/sessions/') ||
    path.includes('/lessons/') ||
    path.includes('/activities/') ||
    path.includes('/assignments/');

  function toggleCollapsed() {
    savePreference(!collapsed);
  }

  return (
    <div
      className={`lms-shell lms-consolidated${focusedPlayer ? ' lms-shell--focused' : ''}`}
      data-lms-theme={theme}
      data-sidebar-collapsed={collapsed}
    >
      <a className="lms-skip" href="#lms-content">
        Skip to learning content
      </a>
      <aside className="lms-sidebar" aria-label="Student navigation">
        <div className="lms-sidebar__brand">
          <Brand href={lmsHref('/learn')} />
        </div>
        <SidebarNavigation
          path={path}
          onSignOut={() => void signOut({ redirectUrl: lmsHref('/learn') })}
        />
        <button
          className="lms-sidebar__collapse"
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={toggleCollapsed}
        >
          <span aria-hidden="true">{collapsed ? '→' : '←'}</span>
          <span>{collapsed ? 'Expand' : 'Collapse'}</span>
        </button>
      </aside>
      <div className="lms-workspace">
        <header className="lms-topbar">
          <button
            className="lms-menu-trigger"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            aria-controls="lms-mobile-navigation"
            aria-label={drawerOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setDrawerOpen(true)}
          >
            <span aria-hidden="true">☰</span>
          </button>
          <Brand className="lms-mobile-brand" href={lmsHref('/learn')} />
          <div className="lms-topbar__controls">
            <DashboardThemeToggle className="lms-theme-toggle" />
            <AccountMenu
              user={user}
              className="lms-account-menu"
              links={[
                { label: 'Profile', href: lmsHref('/learn/profile') },
                { label: 'Help Center', href: lmsHref('/learn/support') },
              ]}
              showSignOut={false}
              onSignOut={async () => {
                await signOut({ redirectUrl: lmsHref('/learn') });
              }}
            />
          </div>
        </header>
        <main id="lms-content" className="lms-content">
          {children}
        </main>
        <footer className="lms-footer">
          <span>MentoraLM Learning</span>
          <Link href={websiteHref('/dashboard')}>Student Dashboard ↗</Link>
        </footer>
      </div>
      {drawerOpen && (
        <DashboardDialog
          id="lms-mobile-navigation"
          title="Student navigation"
          onClose={() => setDrawerOpen(false)}
          className="lms-nav-dialog"
        >
          <SidebarNavigation
            path={path}
            onNavigate={() => setDrawerOpen(false)}
            onSignOut={() => void signOut({ redirectUrl: lmsHref('/learn') })}
          />
        </DashboardDialog>
      )}
    </div>
  );
}
