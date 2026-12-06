'use client';
import Link from 'next/link';
import {
  useDashboardTheme,
  DashboardThemeToggle,
} from '../dashboard/theme/DashboardTheme';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AccountIdentity } from '../auth/UserAvatar';
import { LmsIcon } from './LmsPrimitives';
import { AccountMenu } from '../auth/AccountMenu';
import { useClerk } from '@clerk/nextjs';
import { Brand } from '../layout/Brand';
import { lmsHref, websiteHref, lmsInternalPath } from '@/lib/platform/domains';
import {
  isFocusedLessonPath,
  studentPrimaryTabs,
  studentTabForPath,
} from '@/lib/lms/student-dashboard';
const secondary = [
  ['Lectures', '/learn/lectures'],
  ['Assignments', '/learn/assignments'],
  ['Resources', '/learn/resources'],
  ['Attendance', '/learn/attendance'],
  ['Certificates', '/learn/certificates'],
  ['Discussions', '/learn/discussions'],
] as const;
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
  const [hash, setHash] = useState('');
  const [recordingFocused, setRecordingFocused] = useState(false);
  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    const updateFocus = (event: Event) => {
      const active = (event as CustomEvent<{ active?: boolean }>).detail
        ?.active;
      setRecordingFocused(Boolean(active));
    };
    updateHash();
    window.addEventListener('hashchange', updateHash);
    window.addEventListener('lms:focus-mode', updateFocus);
    return () => {
      window.removeEventListener('hashchange', updateHash);
      window.removeEventListener('lms:focus-mode', updateFocus);
    };
  }, []);
  const activeTab = studentTabForPath(path, hash);
  const focused = recordingFocused || isFocusedLessonPath(path);
  const learning =
    !['/learn', '/learn/chat', '/learn/profile'].includes(path) &&
    !path.startsWith('/learn/support');
  return (
    <div
      className="lms-shell"
      data-lms-theme={theme}
      data-lms-focus-mode={focused ? 'true' : 'false'}
    >
      <a className="lms-skip" href="#lms-content">
        Skip to learning content
      </a>
      <header className="lms-header">
        <div className="lms-appbar">
          <Brand href={lmsHref('/learn')} />
          <nav aria-label="LMS primary navigation">
            {studentPrimaryTabs.map(({ label, href }) => (
              <Link
                key={href}
                href={
                  href.includes('#')
                    ? `${lmsHref(href.split('#')[0])}#${href.split('#')[1]}`
                    : href.startsWith('/learn')
                      ? lmsHref(href)
                      : websiteHref(href)
                }
                prefetch={false}
                aria-current={
                  (
                    href === '/learn/lectures'
                      ? activeTab === 'Learn'
                      : href.includes('#')
                        ? activeTab === 'Schedule'
                        : href === '/learn/assignments'
                          ? activeTab === 'Tasks'
                          : path === href
                  )
                    ? 'page'
                    : undefined
                }
              >
                <LmsIcon name={label.toLowerCase()} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="lms-header-controls">
            <DashboardThemeToggle className="lms-theme-toggle" />
            <AccountMenu
              user={user}
              className="lms-account-menu"
              links={[
                { label: 'Profile', href: lmsHref('/learn/profile') },
                { label: 'Support', href: lmsHref('/learn/support') },
              ]}
              onSignOut={async () => {
                await signOut({ redirectUrl: lmsHref('/learn') });
              }}
            />
          </div>
        </div>
      </header>
      <aside className="lms-desktop-sidebar" aria-label="Student workspace">
        <nav
          className="lms-desktop-sidebar-primary"
          aria-label="Student navigation"
        >
          {studentPrimaryTabs.map(({ label, href }) => (
            <Link
              key={label}
              href={
                href.includes('#')
                  ? `${lmsHref(href.split('#')[0])}#${href.split('#')[1]}`
                  : lmsHref(href)
              }
              aria-current={activeTab === label ? 'page' : undefined}
              prefetch={false}
            >
              <LmsIcon
                name={
                  href.endsWith('#live-classes')
                    ? 'schedule'
                    : href === '/learn/assignments'
                      ? 'tasks'
                      : label.toLowerCase()
                }
              />
              {label}
            </Link>
          ))}
        </nav>
        <span className="lms-desktop-sidebar-label">YOUR LEARNING</span>
        <nav
          className="lms-desktop-sidebar-secondary"
          aria-label="More learning"
        >
          {secondary
            .filter(([label]) => label !== 'Assignments')
            .map(([label, href]) => (
              <Link
                key={href}
                href={lmsHref(href)}
                aria-current={
                  path === href ||
                  (href === '/learn/assignments' &&
                    path.includes('/assignments/')) ||
                  (href === '/learn/discussions' &&
                    path.startsWith('/learn/discussions/')) ||
                  (href === '/learn/certificates' &&
                    path.startsWith('/learn/certificates/')) ||
                  (href === '/learn/lectures' &&
                    path.startsWith('/learn/courses/') &&
                    !path.includes('/assignments/'))
                    ? 'page'
                    : undefined
                }
                prefetch={false}
              >
                <LmsIcon
                  name={
                    label === 'Lectures'
                      ? 'lesson'
                      : label === 'Assignments'
                        ? 'assignment'
                        : label === 'Resources'
                          ? 'resource'
                          : label === 'Discussions'
                            ? 'chat'
                            : label === 'Certificates'
                              ? 'certificate'
                              : 'attendance'
                  }
                />
                {label}
              </Link>
            ))}
          <Link
            href={lmsHref('/learn/chat')}
            aria-current={path === '/learn/chat' ? 'page' : undefined}
            prefetch={false}
          >
            <LmsIcon name="chat" /> Chat
          </Link>
        </nav>
      </aside>
      {(learning || path === '/learn') && (
        <nav
          className={`lms-subnav${path === '/learn' ? ' lms-subnav--home' : ''}`}
          aria-label="Learn navigation"
        >
          {secondary.map(([label, href]) => (
            <Link
              key={href}
              href={
                href.startsWith('/learn') ? lmsHref(href) : websiteHref(href)
              }
              prefetch={false}
              aria-current={
                path === href ||
                (href === '/learn/assignments' &&
                  path.includes('/assignments/')) ||
                (href === '/learn/discussions' &&
                  path.startsWith('/learn/discussions/')) ||
                (href === '/learn/certificates' &&
                  path.startsWith('/learn/certificates/')) ||
                (href === '/learn/lectures' &&
                  path.startsWith('/learn/courses/') &&
                  !path.includes('/assignments/'))
                  ? 'page'
                  : undefined
              }
            >
              <LmsIcon
                name={
                  label === 'Lectures'
                    ? 'lesson'
                    : label === 'Assignments'
                      ? 'assignment'
                      : label === 'Resources'
                        ? 'resource'
                        : label === 'Discussions'
                          ? 'chat'
                          : label === 'Certificates'
                            ? 'certificate'
                            : 'attendance'
                }
              />
              {label}
            </Link>
          ))}
        </nav>
      )}
      <nav className="lms-mobile-tabs" aria-label="Student navigation">
        {studentPrimaryTabs.map(({ label, href }) => (
          <Link
            key={label}
            href={
              href.includes('#')
                ? `${lmsHref(href.split('#')[0])}#${href.split('#')[1]}`
                : lmsHref(href)
            }
            aria-current={activeTab === label ? 'page' : undefined}
            aria-label={label}
            prefetch={false}
          >
            <LmsIcon
              name={
                href.endsWith('#live-classes')
                  ? 'schedule'
                  : href === '/learn/assignments'
                    ? 'tasks'
                    : label.toLowerCase()
              }
            />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <main id="lms-content" className="lms-content">
        {children}
      </main>
      <footer className="lms-footer">
        <span>MentoraLM Learning</span>
        <Link href={websiteHref('/dashboard')}>Student Dashboard ↗</Link>
      </footer>
    </div>
  );
}
